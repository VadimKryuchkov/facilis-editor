use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::extract::{ConnectInfo, FromRequestParts, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use rust_embed::RustEmbed;
use serde::Deserialize;
use tokio::sync::Mutex;

mod fs;
mod git;
mod ha;
mod log;
mod schema;
mod syntax;
mod workspace;

use crate::fs::ApiError;
use crate::git::Git;

#[derive(RustEmbed)]
#[folder = "web/"]
struct Assets;

pub struct AppState {
    pub root: PathBuf,
    pub git: Git,
    /// Files, git and Home Assistant calls; held across a whole save or `/api/apply`.
    pub lock: Mutex<()>,
    /// The workspace file only: its own mutex, so a slow config check or reload does not make
    /// every caret save and tab switch wait behind it.
    pub ws_lock: Mutex<()>,
    pub ha_base: String,
    pub ha_token: String,
    pub workspace: workspace::Store,
}

pub fn build_state(root: PathBuf, git_dir: PathBuf, ha_base: String, ha_token: String) -> Arc<AppState> {
    let git = Git::new(git_dir, root.clone());
    let _ = git.ensure_repo();
    // the workspace lives next to the git history: /data/config.git → /data/workspace.json
    let ws_path = git.dir.parent().map(|p| p.join("workspace.json")).unwrap_or_else(|| PathBuf::from("/data/workspace.json"));
    Arc::new(AppState { root, git, lock: Mutex::new(()), ws_lock: Mutex::new(()), ha_base, ha_token, workspace: workspace::Store::new(ws_path) })
}

pub fn app(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/api/tree", get(tree))
        .route("/api/file", get(read_file).post(save_file))
        .route("/api/syntax", post(check_syntax))
        .route("/api/mkdir", post(mkdir))
        .route("/api/rename", post(rename))
        .route("/api/delete", post(delete))
        .route("/api/history", get(history))
        .route("/api/diff", get(diff))
        .route("/api/restore", post(restore))
        .route("/api/check", post(check_ha))
        .route("/api/states", get(ha_states))
        .route("/api/stat", post(ha_stat))
        .route("/api/lists", get(ha_lists))
        .route("/api/custom-schemas", get(custom_schemas))
        .route("/api/apply", post(ha_apply))
        .route("/api/workspace", get(workspace_get))
        .route("/api/workspace/place", post(workspace_place))
        .route("/api/workspace/tabs", post(workspace_tabs))
        // The axum default limit is 2 MB: a large YAML/JSON file failed to save with a vague error.
        .layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024))
        .fallback(static_fallback)
        .with_state(state)
}


/// Blocking work (git, fs, ureq) runs off the tokio worker: otherwise one save or a config
/// check (seconds to a minute) freezes the whole API, /health included.
async fn block<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> T {
    tokio::task::spawn_blocking(f).await.expect("blocking task")
}

/// Ingress: only the Supervisor proxy (172.30.32.2) and local checks (health, an oneshot
/// call without an address) get in. Everything else gets 403.
fn allowed(addr: Option<SocketAddr>) -> bool {
    match addr {
        None => true, // oneshot in tests, no address
        Some(a) => a.ip().to_string() == "172.30.32.2" || a.ip().is_loopback(),
    }
}

/// The client address, when there is one (oneshot tests have none, which is not a refusal).
pub struct Peer(pub Option<SocketAddr>);

impl<S: Send + Sync> FromRequestParts<S> for Peer {
    type Rejection = std::convert::Infallible;
    async fn from_request_parts(parts: &mut axum::http::request::Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(Peer(parts.extensions.get::<ConnectInfo<SocketAddr>>().map(|c| c.0)))
    }
}

macro_rules! guard {
    ($info:expr) => {
        if !allowed($info.0) {
            return ApiError::new("forbidden").into_response();
        }
    };
}

#[derive(Deserialize)]
struct PathQ {
    #[serde(default)]
    path: String,
}

async fn tree(State(st): State<Arc<AppState>>, info: Peer, Query(q): Query<PathQ>) -> Response {
    guard!(info);
    let root = st.root.clone();
    match block(move || fs::list(&root, &q.path)).await {
        Ok(v) => Json(v).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn read_file(State(st): State<Arc<AppState>>, info: Peer, Query(q): Query<PathQ>) -> Response {
    guard!(info);
    let root = st.root.clone();
    let path = q.path.clone();
    match block(move || fs::read(&root, &path)).await {
        Ok(text) => Json(serde_json::json!({ "path": q.path, "text": text })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
struct SaveBody {
    path: String,
    text: String,
    /// The file text as it was on disk when the tab was opened. If the disk changed —
    /// 409: otherwise a tab opened half an hour ago silently overwrites Home Assistant edits.
    #[serde(default)]
    expect: Option<String>,
}

async fn save_file(State(st): State<Arc<AppState>>, info: Peer, body: Result<Json<SaveBody>, axum::extract::rejection::JsonRejection>) -> Response {
    guard!(info);
    // Body over the limit (16 MB): a dedicated code so the front end can show a translated error.
    let b = match body {
        Ok(Json(b)) => b,
        Err(e) if e.status() == StatusCode::PAYLOAD_TOO_LARGE => return ApiError::new("too_large").into_response(),
        Err(_) => return ApiError::new("bad_request").into_response(),
    };
    let _g = st.lock.lock().await;
    let (root, git) = (st.root.clone(), st.git.clone());
    block(move || {
        // Invalid YAML/JSON is never saved; an empty new file can be created.
        let exists = fs::resolve(&root, &b.path).map(|(_, p)| p.exists()).unwrap_or(false);
        if !(b.text.is_empty() && !exists) {
            match syntax::check(&b.path, &b.text) {
                Ok(errors) if !errors.is_empty() => {
                    return (StatusCode::UNPROCESSABLE_ENTITY, Json(serde_json::json!({ "code": "syntax_error", "errors": errors }))).into_response();
                }
                Err(e) => return e.into_response(),
                _ => {}
            }
        }
        if let Some(expect) = &b.expect {
            match fs::read(&root, &b.path) {
                Ok(disk) if disk != *expect => {
                    return (StatusCode::CONFLICT, Json(serde_json::json!({ "code": "conflict" }))).into_response();
                }
                Ok(_) => {}
                Err(e) if e.code == "not_found" => {} // the file does not exist yet
                Err(_) => {}
            }
        }
        if let Err(e) = fs::write(&root, &b.path, &b.text) {
            return e.into_response();
        }
        let rel = fs::rel_norm(&b.path).unwrap_or_default();
        // Commit the text we wrote, not whatever the file holds when git runs: Home Assistant
        // may rewrite the same file between our write and the commit.
        let committed = git.commit_blob(&format!("edit {rel}"), &rel, &b.text).unwrap_or(false);
        Json(serde_json::json!({ "ok": true, "committed": committed })).into_response()
    }).await
}

async fn check_syntax(State(_st): State<Arc<AppState>>, info: Peer, Json(b): Json<SaveBody>) -> Response {
    guard!(info);
    match block(move || syntax::check(&b.path, &b.text)).await {
        Ok(errors) => Json(serde_json::json!({ "errors": errors })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
struct DirBody {
    path: String,
}

async fn mkdir(State(st): State<Arc<AppState>>, info: Peer, Json(b): Json<DirBody>) -> Response {
    guard!(info);
    let _g = st.lock.lock().await;
    let (root, git) = (st.root.clone(), st.git.clone());
    block(move || {
        if let Err(e) = fs::mkdir(&root, &b.path) {
            return e.into_response();
        }
        let rel = fs::rel_norm(&b.path).unwrap_or_default();
        let _ = git.commit_paths(&format!("mkdir {rel}"), &[rel.as_str()]).ok();
        Json(serde_json::json!({ "ok": true })).into_response()
    }).await
}

#[derive(Deserialize)]
struct RenameBody {
    from: String,
    to: String,
}

async fn rename(State(st): State<Arc<AppState>>, info: Peer, Json(b): Json<RenameBody>) -> Response {
    guard!(info);
    let _g = st.lock.lock().await;
    let (root, git) = (st.root.clone(), st.git.clone());
    block(move || {
        if let Err(e) = fs::rename(&root, &b.from, &b.to) {
            return e.into_response();
        }
        let from = fs::rel_norm(&b.from).unwrap_or_default();
        let to = fs::rel_norm(&b.to).unwrap_or_default();
        let _ = git.commit_paths(&format!("rename {from} -> {to}"), &[from.as_str(), to.as_str()]).ok();
        Json(serde_json::json!({ "ok": true })).into_response()
    }).await
}

async fn delete(State(st): State<Arc<AppState>>, info: Peer, Json(b): Json<DirBody>) -> Response {
    guard!(info);
    let _g = st.lock.lock().await;
    let (root, git) = (st.root.clone(), st.git.clone());
    block(move || {
        if let Err(e) = fs::delete(&root, &b.path) {
            return e.into_response();
        }
        let rel = fs::rel_norm(&b.path).unwrap_or_default();
        let _ = git.commit_paths(&format!("delete {rel}"), &[rel.as_str()]).ok();
        Json(serde_json::json!({ "ok": true })).into_response()
    }).await
}

#[derive(Deserialize)]
struct HistoryQ {
    path: String,
}

async fn history(State(st): State<Arc<AppState>>, info: Peer, Query(q): Query<HistoryQ>) -> Response {
    guard!(info);
    let root = st.root.clone();
    let path = q.path.clone();
    let git = st.git.clone();
    block(move || {
        let rel = match fs::resolve(&root, &path) {
            Ok((rel, _)) => rel,
            Err(e) => return e.into_response(),
        };
        match git.history(&rel, 20) {
            Ok(v) => Json(v).into_response(),
            Err(e) => e.into_response(),
        }
    }).await
}

#[derive(Deserialize)]
struct DiffQ {
    path: String,
    hash: String,
}

async fn diff(State(st): State<Arc<AppState>>, info: Peer, Query(q): Query<DiffQ>) -> Response {
    guard!(info);
    let (root, git) = (st.root.clone(), st.git.clone());
    let (path, hash) = (q.path.clone(), q.hash.clone());
    block(move || {
        let rel = match fs::resolve(&root, &path) {
            Ok((rel, _)) => rel,
            Err(e) => return e.into_response(),
        };
        match git.diff(&rel, &hash) {
            Ok(d) => Json(serde_json::json!({ "diff": d })).into_response(),
            Err(e) => e.into_response(),
        }
    }).await
}

#[derive(Deserialize)]
struct RestoreBody {
    path: String,
    hash: String,
    /// Same contract as `POST /api/file`: the text the tab was opened with. Restoring an old
    /// version over edits Home Assistant made after the tab was opened needs the caller to
    /// confirm — a 409 makes the front end ask, instead of silently overwriting.
    #[serde(default)]
    expect: Option<String>,
}

async fn restore(State(st): State<Arc<AppState>>, info: Peer, Json(b): Json<RestoreBody>) -> Response {
    guard!(info);
    let _g = st.lock.lock().await;
    let (root, git) = (st.root.clone(), st.git.clone());
    block(move || {
        let rel = match fs::resolve(&root, &b.path) {
            Ok((rel, _)) => rel,
            Err(e) => return e.into_response(),
        };
        if let Some(expect) = &b.expect {
            match fs::read(&root, &rel) {
                Ok(disk) if disk != *expect => {
                    return (StatusCode::CONFLICT, Json(serde_json::json!({ "code": "conflict" }))).into_response();
                }
                Ok(_) => {}
                Err(e) if e.code == "not_found" => {}
                Err(_) => {}
            }
        }
        let text = match git.show(&rel, &b.hash) {
            Ok(t) => t,
            Err(e) => return e.into_response(),
        };
        if let Err(e) = fs::write(&root, &rel, &text) {
            return e.into_response();
        }
        let _ = git.commit_blob(&format!("restore {rel} to {}", &b.hash[..b.hash.len().min(7)]), &rel, &text).ok();
        Json(serde_json::json!({ "ok": true, "text": text })).into_response()
    }).await
}

async fn check_ha(State(st): State<Arc<AppState>>, info: Peer) -> Response {
    guard!(info);
    let (base, token) = (st.ha_base.clone(), st.ha_token.clone());
    match block(move || ha::check_config(&base, &token)).await {
        Ok(r) => Json(r).into_response(),
        Err(e) => e.into_response(),
    }
}

/// Apply the Home Assistant configuration: {mode: "reload"} — reload_all, {mode: "restart"} — restart.
async fn ha_apply(State(st): State<Arc<AppState>>, info: Peer, Json(b): Json<ApplyBody>) -> Response {
    guard!(info);
    let _g = st.lock.lock().await;
    if b.mode != "reload" && b.mode != "restart" {
        return ApiError::new("bad_request").into_response();
    }
    let (base, token, mode) = (st.ha_base.clone(), st.ha_token.clone(), b.mode.clone());
    match block(move || ha::apply(&base, &token, &mode)).await {
        Ok(()) => Json(serde_json::json!({ "ok": true, "mode": b.mode })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
struct ApplyBody {
    mode: String,
}

/// Config keys of the custom integrations installed in this instance (custom_components/*).
async fn custom_schemas(State(st): State<Arc<AppState>>, info: Peer) -> Response {
    guard!(info);
    let root = st.root.clone();
    // it walks custom_components/ and reads schema.py/const.py of every integration: disk
    // work belongs off the tokio worker like every other handler here
    Json(block(move || schema::custom_components(&root)).await).into_response()
}

/// Live lists from the Home Assistant WebSocket API: services, trigger and condition platforms.
async fn ha_lists(State(st): State<Arc<AppState>>, info: Peer) -> Response {
    guard!(info);
    let (base, token) = (st.ha_base.clone(), st.ha_token.clone());
    match block(move || ha::lists(&base, &token)).await {
        Ok(l) => Json(l).into_response(),
        Err(e) => e.into_response(),
    }
}

/// Entity ids and their compact state from Home Assistant (GET /api/states): the ids feed
/// autocompletion, the states feed the hover tip.
async fn ha_states(State(st): State<Arc<AppState>>, info: Peer) -> Response {
    guard!(info);
    let (base, token) = (st.ha_base.clone(), st.ha_token.clone());
    match block(move || ha::states(&base, &token)).await {
        Ok(s) => Json(s).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
struct StatBody {
    /// The paths to look at, relative to /config. The tip asks for a few at a time (after a
    /// save, on file open), never on hover.
    #[serde(default)]
    paths: Vec<String>,
    /// The secrets files whose key names to read, if any.
    #[serde(default)]
    secrets: Vec<String>,
}

/// POST /api/stat — existence, size and mtime of a few paths, plus the key names of the secrets
/// files. Read-only; the values of the secrets are never returned.
async fn ha_stat(State(st): State<Arc<AppState>>, info: Peer, body: Result<Json<StatBody>, axum::extract::rejection::JsonRejection>) -> Response {
    guard!(info);
    let b = match body {
        Ok(Json(b)) => b,
        Err(_) => return ApiError::new("bad_request").into_response(),
    };
    let root = st.root.clone();
    let out = block(move || {
        let mut paths = serde_json::Map::new();
        for p in b.paths.iter().take(64) {
            paths.insert(p.clone(), serde_json::to_value(fs::stat(&root, p)).unwrap_or(serde_json::Value::Null));
        }
        let mut secrets = serde_json::Map::new();
        for s in b.secrets.iter().take(8) {
            let mut keys = fs::secret_keys(&root, s);
            keys.sort();
            secrets.insert(s.clone(), serde_json::json!(keys));
        }
        serde_json::json!({ "paths": paths, "secretKeys": secrets })
    }).await;
    Json(out).into_response()
}

/// The workspace owner: the Home Assistant user id the Supervisor adds to every ingress
/// request. Without the header (a direct call, a test) it falls back to `local`.
fn ws_user(headers: &axum::http::HeaderMap) -> String {
    headers
        .get("x-remote-user-id")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() <= 128)
        .unwrap_or_else(|| "local".to_string())
}

/// GET /api/workspace — this user's open tabs, active tab and per-file caret places.
async fn workspace_get(State(st): State<Arc<AppState>>, info: Peer, headers: axum::http::HeaderMap) -> Response {
    guard!(info);
    let user = ws_user(&headers);
    let _g = st.ws_lock.lock().await;
    let store = st.workspace.path.clone();
    block(move || Json(workspace::Store::new(store).get(&user))).await.into_response()
}

/// POST /api/workspace/place — merge one file's caret place; other paths are untouched.
async fn workspace_place(
    State(st): State<Arc<AppState>>,
    info: Peer,
    headers: axum::http::HeaderMap,
    body: Result<Json<serde_json::Value>, axum::extract::rejection::JsonRejection>,
) -> Response {
    guard!(info);
    let user = ws_user(&headers);
    let b = match body {
        Ok(Json(b)) => b,
        Err(_) => return ApiError::new("bad_request").into_response(),
    };
    let _g = st.ws_lock.lock().await;
    let store = st.workspace.path.clone();
    match block(move || workspace::Store::new(store).set_place(&user, &b)).await {
        Ok(v) => Json(v).into_response(),
        Err(e) if e.starts_with("bad_request") => ApiError::with("bad_request", e).into_response(),
        Err(_) => ApiError::new("workspace_failed").into_response(),
    }
}

/// POST /api/workspace/tabs — replace the open set and the active tab.
async fn workspace_tabs(
    State(st): State<Arc<AppState>>,
    info: Peer,
    headers: axum::http::HeaderMap,
    body: Result<Json<serde_json::Value>, axum::extract::rejection::JsonRejection>,
) -> Response {
    guard!(info);
    let user = ws_user(&headers);
    let b = match body {
        Ok(Json(b)) => b,
        Err(_) => return ApiError::new("bad_request").into_response(),
    };
    let _g = st.ws_lock.lock().await;
    let store = st.workspace.path.clone();
    match block(move || workspace::Store::new(store).set_tabs(&user, &b)).await {
        Ok(v) => Json(v).into_response(),
        Err(e) if e.starts_with("bad_request") => ApiError::with("bad_request", e).into_response(),
        Err(_) => ApiError::new("workspace_failed").into_response(),
    }
}

/// The fallback route: same ingress-only rule as the API. A static file from a LAN address
/// would otherwise answer 200 while every API call answers 403.
async fn static_fallback(info: Peer, uri: axum::http::Uri) -> Response {
    guard!(info);
    static_asset(uri).await
}

async fn static_asset(uri: axum::http::Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    match Assets::get(path) {
        Some(file) => {
            let mime = match path.rsplit_once('.').map(|(_, e)| e) {
                Some("html") => "text/html; charset=utf-8",
                Some("js") => "text/javascript; charset=utf-8",
                Some("css") => "text/css; charset=utf-8",
                Some("png") => "image/png",
                Some("svg") => "image/svg+xml",
                _ => "application/octet-stream",
            };
            let mut body = file.data.into_owned();
            if path == "index.html" {
                let lang = std::env::var("FACILIS_LANG").unwrap_or_default();
                // the locale code goes into the data-lang attribute: letters and a hyphen only (zh-Hans, pt-BR)
                let ok = (2..=10).contains(&lang.len())
                    && lang.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
                let lang = if ok { lang } else { String::new() };
                // The version in the query string makes every release a new URL for the
                // scripts: a browser that cached the previous ones cannot serve them again.
                let v = env!("CARGO_PKG_VERSION");
                let html = String::from_utf8_lossy(&body)
                    .replace("__LANG__", &lang)
                    .replace(".js\"", &format!(".js?v={v}\""))
                    .replace(".css\"", &format!(".css?v={v}\""));
                body = html.into_bytes();
            }
            // No validators are sent, so a browser would otherwise keep an old i18n.js or app.js
            // and a fresh binary would look like it changed nothing: always revalidate.
            ([("content-type", mime), ("cache-control", "no-cache")], body).into_response()
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

fn log_level() -> String {
    std::fs::read_to_string("/data/options.json").ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v.get("log_level").and_then(|x| x.as_str()).map(|x| x.to_string()))
        .unwrap_or_else(|| "info".to_string())
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8099);
    let root = std::env::var("CONFIG_DIR").ok().map(PathBuf::from).unwrap_or_else(|| {
        if std::path::Path::new("/homeassistant").is_dir() { PathBuf::from("/homeassistant") } else { PathBuf::from("/config") }
    });
    let git_dir = std::env::var("GIT_DIR_FACILIS").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/data/config.git"));
    let ha_base = std::env::var("HA_API_BASE").unwrap_or_else(|_| "http://172.30.32.2/core/api".to_string());
    let ha_token = std::env::var("SUPERVISOR_TOKEN").unwrap_or_default();
    let level = log_level();
    log::init(&level);
    let state = build_state(root, git_dir, ha_base, ha_token);
    log::info(&format!(
        "Facilis starting: config={}, git={}, port={}, log_level={}",
        state.root.display(),
        state.git.dir.display(),
        port,
        level
    ));
    log::debug(&format!(
        "workspace={}, ha_api={}, supervisor_token={}",
        state.workspace.path.display(),
        state.ha_base,
        if state.ha_token.is_empty() { "missing" } else { "present" }
    ));
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await.expect("bind");
    // Clean shutdown on SIGTERM/SIGINT so the Supervisor does not log "default signal handler".
    let shutdown = async {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("signal");
        tokio::select! {
            _ = term.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    };
    axum::serve(listener, app(state).into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(shutdown)
        .await
        .expect("serve");
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    fn state() -> (tempfile::TempDir, tempfile::TempDir, Arc<AppState>) {
        let root = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(root.path().join("packages")).unwrap();
        std::fs::write(root.path().join("configuration.yaml"), "a: 1\n").unwrap();
        std::fs::write(root.path().join("packages/x.yaml"), "b: 2\n").unwrap();
        let st = build_state(root.path().to_path_buf(), data.path().join("config.git"), "http://127.0.0.1:1/api".into(), String::new());
        (root, data, st)
    }

    async fn call(st: &Arc<AppState>, method: &str, uri: &str, body: Option<serde_json::Value>) -> (StatusCode, serde_json::Value) {
        call_as(st, method, uri, body, None).await
    }

    async fn call_as(st: &Arc<AppState>, method: &str, uri: &str, body: Option<serde_json::Value>, user: Option<&str>) -> (StatusCode, serde_json::Value) {
        let mut rb = Request::builder().method(method).uri(uri).header("content-type", "application/json");
        if let Some(u) = user { rb = rb.header("x-remote-user-id", u); }
        let req = rb.body(match body {
            Some(b) => Body::from(b.to_string()),
            None => Body::empty(),
        }).unwrap();
        let resp = app(st.clone()).oneshot(req).await.unwrap();
        let status = resp.status();
        let bytes = resp.into_body().collect().await.unwrap().to_bytes();
        let v = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
        (status, v)
    }

    #[tokio::test]
    async fn tree_and_file_roundtrip() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "GET", "/api/tree?path=", None).await;
        assert_eq!(s, 200);
        assert!(v.to_string().contains("configuration.yaml"));
        let (s, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(s, 200);
        assert_eq!(v["text"], "a: 1\n");
        let (s, v) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 9\n"}))).await;
        assert_eq!(s, 200);
        assert_eq!(v["committed"], true);
        let (_s, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(v["text"], "a: 9\n");
    }

    #[tokio::test]
    async fn static_assets_require_ingress_too() {
        // a request that carries a non-ingress peer address must not get the HTML/JS
        let st = state().2;
        let req = Request::builder().uri("/app.js").body(Body::empty()).unwrap();
        let mut req = req;
        req.extensions_mut().insert(axum::extract::ConnectInfo(SocketAddr::from(([192, 168, 10, 50], 40000))));
        let resp = app(st).oneshot(req).await.unwrap();
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn version_matches_between_config_yaml_and_cargo_toml() {
        // three places carry the number (config.yaml, Cargo.toml, Cargo.lock) plus the release
        // tag: a mismatch here ships a repeat release under an old version
        let cfg = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/facilis/config.yaml")).unwrap();
        let v_cfg = cfg.lines().find_map(|l| l.strip_prefix("version:")).map(|v| v.trim().trim_matches('"').to_string()).unwrap();
        let lock = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.lock")).unwrap();
        assert_eq!(v_cfg, env!("CARGO_PKG_VERSION"), "config.yaml vs Cargo.toml");
        assert!(lock.contains(&format!("name = \"facilis\"\nversion = \"{}\"", env!("CARGO_PKG_VERSION"))), "Cargo.lock facilis entry");
    }

    #[tokio::test]
    async fn assets_are_not_cached_without_revalidation() {
        let r = static_asset(axum::http::Uri::from_static("/app.js")).await;
        assert_eq!(r.headers().get("cache-control").unwrap(), "no-cache");
        // index.html points at the scripts with the version in the query string
        let r = static_asset(axum::http::Uri::from_static("/")).await;
        let body = axum::body::to_bytes(r.into_body(), usize::MAX).await.unwrap();
        let html = String::from_utf8_lossy(&body);
        assert!(html.contains(&format!("app.js?v={}", env!("CARGO_PKG_VERSION"))), "versioned script url");
        assert!(html.contains("style.css?v="), "versioned stylesheet url");
    }

    #[tokio::test]
    async fn workspace_per_user_and_deltas() {
        let (_r, _d, st) = state();
        // nothing yet: defaults
        let (s, v) = call_as(&st, "GET", "/api/workspace", None, Some("u1")).await;
        assert_eq!(s, 200);
        assert_eq!(v["tabs"], serde_json::json!([]));
        // tabs for one user
        let (s, _) = call_as(&st, "POST", "/api/workspace/tabs", Some(serde_json::json!({
            "tabs": [{"path": "configuration.yaml", "line": 2, "col": 1, "scroll": 0}], "active": "configuration.yaml"
        })), Some("u1")).await;
        assert_eq!(s, 200);
        // a place for another file does not drop the first
        let (s, _) = call_as(&st, "POST", "/api/workspace/place", Some(serde_json::json!({
            "path": "packages/x.yaml", "line": 7, "col": 3, "scroll": 50
        })), Some("u1")).await;
        assert_eq!(s, 200);
        let (_, v) = call_as(&st, "GET", "/api/workspace", None, Some("u1")).await;
        assert_eq!(v["tabs"][0]["path"], "configuration.yaml");
        assert_eq!(v["places"]["packages/x.yaml"]["line"], 7);
        // another user sees none of it
        let (_, v2) = call_as(&st, "GET", "/api/workspace", None, Some("u2")).await;
        assert_eq!(v2["tabs"], serde_json::json!([]));
        // no header: the local bucket
        let (_, v3) = call_as(&st, "GET", "/api/workspace", None, None).await;
        assert_eq!(v3["places"], serde_json::json!({}));
        // a place without a path is a bad request
        let (s, _) = call_as(&st, "POST", "/api/workspace/place", Some(serde_json::json!({"line": 1})), Some("u1")).await;
        assert_eq!(s, 400);
    }

    #[tokio::test]
    async fn traversal_denied_with_code() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "GET", "/api/file?path=../x", None).await;
        assert_eq!(s, 403);
        assert_eq!(v["code"], "denied");
    }

    #[tokio::test]
    async fn syntax_endpoint() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/syntax", Some(serde_json::json!({"path":"a.yaml","text":"a:\n\tb: 1"}))).await;
        assert_eq!(s, 200);
        assert_eq!(v["errors"][0]["code"], "tab_indent");
        let (_, v) = call(&st, "POST", "/api/syntax", Some(serde_json::json!({"path":"a.md","text":"a:\n\tb: 1"}))).await;
        assert_eq!(v["errors"].as_array().unwrap().len(), 0);
    }

    #[tokio::test]
    async fn history_diff_restore_flow() {
        let (_r, _d, st) = state();
        call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 7\n"}))).await;
        let (s, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        assert_eq!(s, 200);
        let h = v.as_array().unwrap();
        assert_eq!(h.len(), 2);
        let base_hash = h[1]["hash"].as_str().unwrap().to_string();
        let (s, v) = call(&st, "GET", &format!("/api/diff?path=configuration.yaml&hash={base_hash}"), None).await;
        assert_eq!(s, 200);
        assert!(v["diff"].as_str().unwrap().contains("+a: 7"));
        let (s, v) = call(&st, "POST", "/api/restore", Some(serde_json::json!({"path":"configuration.yaml","hash":base_hash}))).await;
        assert_eq!(s, 200);
        assert_eq!(v["text"], "a: 1\n");
        let (_, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(v["text"], "a: 1\n");
        let (_, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        assert_eq!(v.as_array().unwrap().len(), 3);
    }

    #[tokio::test]
    async fn save_conflict_when_disk_changed() {
        let (_r, _d, st) = state();
        // the disk no longer holds what the client saw
        let (s, v) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 2\n","expect":"old: 1\n"}))).await;
        assert_eq!(s, 409);
        assert_eq!(v["code"], "conflict");
        let (_, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(v["text"], "a: 1\n");
        // it matches, save
        let (s, _) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 2\n","expect":"a: 1\n"}))).await;
        assert_eq!(s, 200);
        // no expect
        let (s, _) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 3\n"}))).await;
        assert_eq!(s, 200);
    }

    #[tokio::test]
    async fn invalid_yaml_is_not_saved() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a:\n\tb: 1\n"}))).await;
        assert_eq!(s, 422);
        assert_eq!(v["code"], "syntax_error");
        assert_eq!(v["errors"][0]["code"], "tab_indent");
        let (_, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(v["text"], "a: 1\n");
        let (_, h) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        assert_eq!(h.as_array().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn new_empty_json_allowed_but_bad_json_not() {
        let (_r, _d, st) = state();
        let (s, _) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"new.json","text":""}))).await;
        assert_eq!(s, 200);
        let (s, v) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"new.json","text":"{bad"}))).await;
        assert_eq!(s, 422);
        assert_eq!(v["code"], "syntax_error");
        let (s, _) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"notes.md","text":"not: [yaml"}))).await;
        assert_eq!(s, 200);
    }

    #[tokio::test]
    async fn restore_checks_expect_and_conflicts() {
        let (_r, _d, st) = state();
        // a second version exists, so there is something to restore to
        call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 2\n"}))).await;
        let (_, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        let base_hash = v.as_array().unwrap()[1]["hash"].as_str().unwrap().to_string();
        // Home Assistant changed the file after the tab was opened: 409, nothing written
        let (s, v) = call(&st, "POST", "/api/restore", Some(serde_json::json!({
            "path": "configuration.yaml", "hash": base_hash, "expect": "stale: 0\n"
        }))).await;
        assert_eq!(s, 409, "{v}");
        assert_eq!(v["code"], "conflict");
        let (_, f) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(f["text"], "a: 2\n", "the disk content is untouched");
        // the client's view matches: restore goes through
        let (s, v) = call(&st, "POST", "/api/restore", Some(serde_json::json!({
            "path": "configuration.yaml", "hash": base_hash, "expect": "a: 2\n"
        }))).await;
        assert_eq!(s, 200, "{v}");
        assert_eq!(v["text"], "a: 1\n");
        // without expect (the old contract) it still works
        let (s, _) = call(&st, "POST", "/api/restore", Some(serde_json::json!({
            "path": "configuration.yaml", "hash": base_hash
        }))).await;
        assert_eq!(s, 200);
    }

    #[tokio::test]
    async fn restore_bogus_hash_is_not_found() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/restore", Some(serde_json::json!({
            "path": "configuration.yaml", "hash": "abcdef1"
        }))).await;
        assert_eq!(s, 404, "{v}");
        assert_eq!(v["code"], "not_found");
        let (s, v) = call(&st, "GET", "/api/diff?path=configuration.yaml&hash=abcdef1", None).await;
        assert_eq!(s, 404, "{v}");
        assert_eq!(v["code"], "not_found");
    }

    #[tokio::test]
    async fn restore_after_delete_works() {
        let (_r, _d, st) = state();
        let (_s, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        let base = v.as_array().unwrap()[0]["hash"].as_str().unwrap().to_string();
        let (s, _) = call(&st, "POST", "/api/delete", Some(serde_json::json!({"path":"configuration.yaml"}))).await;
        assert_eq!(s, 200);
        let (s, v) = call(&st, "POST", "/api/restore", Some(serde_json::json!({"path":"configuration.yaml","hash":base}))).await;
        assert_eq!(s, 200, "{v}");
        let (_s, v) = call(&st, "GET", "/api/file?path=configuration.yaml", None).await;
        assert_eq!(v["text"], "a: 1\n");
    }

    #[tokio::test]
    async fn mkdir_rename_delete() {
        let (_r, _d, st) = state();
        let (s, _) = call(&st, "POST", "/api/mkdir", Some(serde_json::json!({"path":"packages/sub"}))).await;
        assert_eq!(s, 200);
        let (s, _) = call(&st, "POST", "/api/rename", Some(serde_json::json!({"from":"packages/x.yaml","to":"packages/sub/y.yaml"}))).await;
        assert_eq!(s, 200);
        let (s, _) = call(&st, "POST", "/api/delete", Some(serde_json::json!({"path":"packages/sub/y.yaml"}))).await;
        assert_eq!(s, 200);
        let (s, v) = call(&st, "GET", "/api/file?path=packages/sub/y.yaml", None).await;
        assert_eq!(s, 404);
        assert_eq!(v["code"], "not_found");
    }

    #[tokio::test]
    async fn apply_validates_mode_and_token() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/apply", Some(serde_json::json!({"mode":"nope"}))).await;
        assert_eq!(s, 400);
        assert_eq!(v["code"], "bad_request");
        let (s, v) = call(&st, "POST", "/api/apply", Some(serde_json::json!({"mode":"reload"}))).await;
        assert_eq!(s, 502);
        assert_eq!(v["code"], "check_unavailable");
    }

    #[tokio::test]
    async fn lists_without_token_reports_unavailable() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "GET", "/api/lists", None).await;
        assert_eq!(s, 502);
        assert_eq!(v["code"], "check_unavailable");
    }

    #[tokio::test]
    async fn states_without_token_reports_unavailable() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "GET", "/api/states", None).await;
        assert_eq!(s, 502);
        assert_eq!(v["code"], "check_unavailable");
    }

    #[tokio::test]
    async fn check_without_token_reports_unavailable() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/check", None).await;
        assert_eq!(s, 502);
        assert_eq!(v["code"], "check_unavailable");
    }

    #[tokio::test]
    async fn health_ok() {
        let (_r, _d, st) = state();
        let resp = app(st).oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(resp.status(), 200);
    }

    #[test]
    fn ingress_allows_only_supervisor_and_loopback() {
        assert!(allowed(None));
        assert!(allowed(Some("172.30.32.2:1234".parse().unwrap())));
        assert!(allowed(Some("127.0.0.1:9999".parse().unwrap())));
        assert!(!allowed(Some("192.168.1.50:1234".parse().unwrap())));
    }

    #[tokio::test]
    async fn foreign_peer_gets_403_forbidden() {
        let (_r, _d, st) = state();
        let addr: SocketAddr = "192.168.1.50:5555".parse().unwrap();
        let mut req = Request::builder().uri("/api/tree?path=").body(Body::empty()).unwrap();
        req.extensions_mut().insert(axum::extract::ConnectInfo(addr));
        let resp = app(st).oneshot(req).await.unwrap();
        assert_eq!(resp.status(), 403);
    }

    #[tokio::test]
    async fn non_text_file_read_is_415() {
        let (root, _d, st) = state();
        std::fs::write(root.path().join("image.png"), [0u8, 1, 2]).unwrap();
        let (s, v) = call(&st, "GET", "/api/file?path=image.png", None).await;
        assert_eq!(s, 415);
        assert_eq!(v["code"], "not_text");
    }

    #[tokio::test]
    async fn file_ops_leave_commits_in_history() {
        let (_r, _d, st) = state();
        let (s, _) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"new.yaml","text":""}))).await;
        assert_eq!(s, 200);
        let (_, v) = call(&st, "GET", "/api/history?path=new.yaml", None).await;
        assert_eq!(v.as_array().unwrap()[0]["message"], "edit new.yaml");
        let (s, _) = call(&st, "POST", "/api/rename", Some(serde_json::json!({"from":"packages/x.yaml","to":"packages/y.yaml"}))).await;
        assert_eq!(s, 200);
        let (_, v) = call(&st, "GET", "/api/history?path=packages/y.yaml", None).await;
        assert_eq!(v.as_array().unwrap()[0]["message"], "rename packages/x.yaml -> packages/y.yaml");
        let (s, _) = call(&st, "POST", "/api/delete", Some(serde_json::json!({"path":"packages/y.yaml"}))).await;
        assert_eq!(s, 200);
        let (_, v) = call(&st, "GET", "/api/history?path=packages/y.yaml", None).await;
        assert_eq!(v.as_array().unwrap()[0]["message"], "delete packages/y.yaml");
    }

    #[tokio::test]
    async fn rename_to_existing_is_409() {
        let (_r, _d, st) = state();
        let (s, v) = call(&st, "POST", "/api/rename", Some(serde_json::json!({"from":"packages/x.yaml","to":"configuration.yaml"}))).await;
        assert_eq!(s, 409);
        assert_eq!(v["code"], "exists");
    }

    #[tokio::test]
    async fn restore_commit_message_names_hash() {
        let (_r, _d, st) = state();
        let (_, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        let base = v.as_array().unwrap()[0]["hash"].as_str().unwrap().to_string();
        call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"configuration.yaml","text":"a: 5\n"}))).await;
        call(&st, "POST", "/api/restore", Some(serde_json::json!({"path":"configuration.yaml","hash":base}))).await;
        let (_, v) = call(&st, "GET", "/api/history?path=configuration.yaml", None).await;
        let msg = v.as_array().unwrap()[0]["message"].as_str().unwrap().to_string();
        assert_eq!(msg, format!("restore configuration.yaml to {}", &base[..7]));
    }

    #[tokio::test]
    async fn stat_endpoint_reports_paths_and_secret_names() {
        let (r, _d, st) = state();
        std::fs::write(r.path().join("secrets.yaml"), "api_key: super-secret\n").unwrap();
        let (s, v) = call(&st, "POST", "/api/stat", Some(serde_json::json!({
            "paths": ["configuration.yaml", "nope.yaml", "../x", ".storage/core"],
            "secrets": ["secrets.yaml"]
        }))).await;
        assert_eq!(s, 200);
        assert_eq!(v["paths"]["configuration.yaml"]["exists"], true);
        assert_eq!(v["paths"]["configuration.yaml"]["is_dir"], false);
        assert!(v["paths"]["configuration.yaml"]["size"].as_u64().unwrap() > 0);
        assert_eq!(v["paths"]["nope.yaml"]["exists"], false);
        // an escape and an excluded path are simply "no such thing", the request itself stays 200
        assert_eq!(v["paths"]["../x"]["exists"], false);
        assert_eq!(v["paths"][".storage/core"]["exists"], false);
        // the secret value never leaves the server, only its key name
        assert_eq!(v["secretKeys"]["secrets.yaml"], serde_json::json!(["api_key"]));
        assert!(!v.to_string().contains("super-secret"), "the value leaked: {v}");
        // no body at all is a bad request, not a panic
        let req = Request::builder().method("POST").uri("/api/stat").body(Body::empty()).unwrap();
        let resp = app(st.clone()).oneshot(req).await.unwrap();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn custom_schemas_lists_installed_integrations() {
        let (r, _d, st) = state();
        let (s, v) = call(&st, "GET", "/api/custom-schemas", None).await;
        assert_eq!(s, 200);
        assert_eq!(v, serde_json::json!([]), "no custom_components yet");
        // a real integration (config/const.py + config/schema.py) is listed with its keys
        let ints = r.path().join("custom_components/myint");
        std::fs::create_dir_all(ints.join("config")).unwrap();
        std::fs::write(ints.join("config/const.py"), "DOMAIN = \"myint\"\nCLIENT_ID = \"client_id\"\n").unwrap();
        std::fs::write(
            ints.join("config/schema.py"),
            "CONFIG_SCHEMA = vol.Schema(\n    {\n        DOMAIN: vol.Schema(\n            {\n                vol.Required(CLIENT_ID): vol.Coerce(str),\n            }\n        )\n    },\n)\n",
        ).unwrap();
        let (s, v) = call(&st, "GET", "/api/custom-schemas", None).await;
        assert_eq!(s, 200);
        assert_eq!(v[0]["name"], "myint", "{v}");
        assert_eq!(v[0]["root"], serde_json::json!(["client_id"]), "{v}");
        // an integration whose schema cannot be read is skipped, not an error
        std::fs::create_dir_all(r.path().join("custom_components/broken")).unwrap();
        let (s, v) = call(&st, "GET", "/api/custom-schemas", None).await;
        assert_eq!(s, 200);
        assert_eq!(v.as_array().unwrap().len(), 1, "{v}");
    }

    #[tokio::test]
    async fn workspace_tabs_are_capped_at_the_api() {
        let (_r, _d, st) = state();
        let many: Vec<serde_json::Value> = (0..101).map(|i| serde_json::json!({"path": format!("f{i}.yaml")})).collect();
        let (s, v) = call_as(&st, "POST", "/api/workspace/tabs", Some(serde_json::json!({"tabs": many, "active": ""})), Some("u1")).await;
        assert_eq!(s, StatusCode::BAD_REQUEST, "{v}");
        assert_eq!(v["code"], "bad_request");
        // the limit itself fits and the answer is the stored record
        let ok: Vec<serde_json::Value> = (0..100).map(|i| serde_json::json!({"path": format!("f{i}.yaml")})).collect();
        let (s, v) = call_as(&st, "POST", "/api/workspace/tabs", Some(serde_json::json!({"tabs": ok, "active": "f0.yaml"})), Some("u1")).await;
        assert_eq!(s, 200, "{v}");
        assert_eq!(v["tabs"].as_array().unwrap().len(), 100);
        // a huge path is refused as well
        let long = "x".repeat(600);
        let (s, _) = call_as(&st, "POST", "/api/workspace/place", Some(serde_json::json!({"path": long, "line": 1})), Some("u1")).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn body_over_limit_is_too_large() {
        let (_r, _d, st) = state();
        let big = format!("a: \"{}\"\n", "x".repeat(17 * 1024 * 1024));
        let (s, v) = call(&st, "POST", "/api/file", Some(serde_json::json!({"path":"big.yaml","text":big}))).await;
        assert_eq!(s, 413);
        assert_eq!(v["code"], "too_large");
    }
}
