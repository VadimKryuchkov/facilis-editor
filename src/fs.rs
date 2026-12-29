use std::fs;
use std::path::{Component, Path, PathBuf};

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;

pub const TEXT_EXT: &[&str] = &[
    "yaml", "yml", "json", "txt", "md", "py", "sh", "conf", "cfg", "ini", "env", "toml", "csv",
    "html", "css", "js", "xml",
];

#[derive(Debug, Serialize)]
pub struct ApiError {
    pub code: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

impl ApiError {
    pub fn new(code: &'static str) -> Self {
        Self { code, message: None }
    }
    pub fn with(code: &'static str, m: impl Into<String>) -> Self {
        Self { code, message: Some(m.into()) }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match self.code {
            "denied" | "forbidden" => StatusCode::FORBIDDEN,
            "not_found" => StatusCode::NOT_FOUND,
            "not_text" => StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "exists" | "conflict" => StatusCode::CONFLICT,
            "io" | "git_unavailable" | "git_failed" => StatusCode::INTERNAL_SERVER_ERROR,
            "check_unavailable" | "check_failed" => StatusCode::BAD_GATEWAY,
            "too_large" => StatusCode::PAYLOAD_TOO_LARGE,
            _ => StatusCode::BAD_REQUEST,
        };
        (status, Json(self)).into_response()
    }
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Entry {
    pub name: String,
    pub is_dir: bool,
}

pub fn has_text_ext(name: &str) -> bool {
    match name.rsplit_once('.') {
        Some((_, ext)) => TEXT_EXT.contains(&ext.to_ascii_lowercase().as_str()),
        None => false,
    }
}

/// Dot files and service folders/files are hidden and not reachable.
///
/// Exclusions are matched by extension/suffix, not by substring:
/// `foo.logic.yaml`, `my.db-notes.yaml`, `arch.tar.yaml` are ordinary Home Assistant files
/// (checked: `!include_dir_named` picks them up), while `home-assistant_v2.db` is a service file,
/// `home-assistant_v2.db-wal`, `home-assistant.log.1`, `backup.tar`.
pub fn is_excluded_rel(rel: &str) -> bool {
    if rel.is_empty() {
        return false;
    }
    let parts: Vec<&str> = rel.split('/').collect();
    if parts.iter().any(|p| p.starts_with('.')) {
        return true;
    }
    for p in &parts {
        if matches!(*p, "__pycache__" | "deps" | "tts" | "image") {
            return true;
        }
    }
    if rel == "www/community" || rel.starts_with("www/community/") {
        return true;
    }
    let name = *parts.last().unwrap();
    is_service_file(name)
}

/// Service file: the SQLite database and its journals (`*.db`, `*.db-shm`, `*.db-wal`, `*.db-journal`),
/// Home Assistant logs (`home-assistant.log`, `.log.1`, `.log.gz`, `.log.fault`) and archives (`*.tar`).
fn is_service_file(name: &str) -> bool {
    if name.ends_with(".tar") || name.ends_with(".db") {
        return true;
    }
    if let Some((_, ext)) = name.rsplit_once(".db-") {
        return matches!(ext, "shm" | "wal" | "journal");
    }
    // Home Assistant log: home-assistant.log, home-assistant.log.1, home-assistant.log.fault, home-assistant.log.gz
    if name.starts_with("home-assistant.log") || name.ends_with(".log") {
        return true;
    }
    if let Some((_, tail)) = name.rsplit_once(".log.") {
        return tail == "gz" || tail.chars().all(|c| c.is_ascii_digit());
    }
    false
}

/// Normalises a relative path: no leading '/', no '..' and no '\\'.
pub fn rel_norm(rel: &str) -> Result<String, ApiError> {
    let rel = rel.trim();
    if rel.contains('\\') || rel.contains('\0') {
        return Err(ApiError::new("denied"));
    }
    let rel = rel.trim_start_matches('/');
    if rel.is_empty() {
        return Ok(String::new());
    }
    let mut out: Vec<String> = Vec::new();
    for c in Path::new(rel).components() {
        match c {
            Component::Normal(s) => out.push(s.to_str().ok_or_else(|| ApiError::new("denied"))?.to_string()),
            Component::CurDir => {}
            _ => return Err(ApiError::new("denied")),
        }
    }
    Ok(out.join("/"))
}

/// Returns (normalised rel, absolute path). For a file that does not exist yet the
/// parent is canonicalised; everything has to stay inside root.
pub fn resolve(root: &Path, rel: &str) -> Result<(String, PathBuf), ApiError> {
    let rel = rel_norm(rel)?;
    if is_excluded_rel(&rel) {
        return Err(ApiError::new("denied"));
    }
    let canon_root = root.canonicalize().map_err(|_| ApiError::new("io"))?;
    let full = canon_root.join(&rel);
    if full.exists() {
        // a symlink is refused: otherwise it gives access to .storage and other excluded paths
        let md = fs::symlink_metadata(&full).map_err(|_| ApiError::new("denied"))?;
        if md.file_type().is_symlink() {
            return Err(ApiError::new("denied"));
        }
        let c = full.canonicalize().map_err(|_| ApiError::new("denied"))?;
        if !c.starts_with(&canon_root) {
            return Err(ApiError::new("denied"));
        }
        // a symlink in a parent folder could lead into an excluded path as well
        if let Ok(crel) = c.strip_prefix(&canon_root) {
            if is_excluded_rel(&crel.to_string_lossy().replace('\\', "/")) {
                return Err(ApiError::new("denied"));
            }
        }
        return Ok((rel, c));
    }
    // a dangling symlink (target missing) is refused too: writing would replace the link with a file
    if let Ok(md) = fs::symlink_metadata(&full) {
        if md.file_type().is_symlink() {
            return Err(ApiError::new("denied"));
        }
    }
    let name = full.file_name().ok_or_else(|| ApiError::new("bad_request"))?;
    let parent = full.parent().unwrap_or(&canon_root);
    let pc = parent.canonicalize().map_err(|_| ApiError::new("denied"))?;
    if !pc.starts_with(&canon_root) {
        return Err(ApiError::new("denied"));
    }
    // A symlink folder in the config (pkg2 -> .storage) would let a new file be created in an
    // excluded path: check the canonical parent, not only the name the user typed.
    if let Ok(prel) = pc.strip_prefix(&canon_root) {
        let mut crel = prel.to_string_lossy().replace('\\', "/");
        if !crel.is_empty() {
            crel.push('/');
        }
        crel.push_str(&name.to_string_lossy());
        if is_excluded_rel(&crel) {
            return Err(ApiError::new("denied"));
        }
    }
    Ok((rel, pc.join(name)))
}

pub fn list(root: &Path, rel: &str) -> Result<Vec<Entry>, ApiError> {
    let (rel, dir) = resolve(root, rel)?;
    if !dir.is_dir() {
        return Err(ApiError::new("bad_request"));
    }
    let mut out = Vec::new();
    for e in fs::read_dir(&dir).map_err(|_| ApiError::new("io"))? {
        let e = e.map_err(|_| ApiError::new("io"))?;
        let name = e.file_name().to_string_lossy().to_string();
        let child_rel = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        if is_excluded_rel(&child_rel) {
            continue;
        }
        let ft = e.file_type().map_err(|_| ApiError::new("io"))?;
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            out.push(Entry { name, is_dir: true });
        } else if has_text_ext(&name) {
            out.push(Entry { name, is_dir: false });
        }
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name)));
    Ok(out)
}

/// Facts about a path for the hover tip: does it exist, is it a folder, how big and how old.
/// Read-only; a path that is excluded or escapes the root is simply reported as missing.
#[derive(Debug, Serialize, PartialEq, Default)]
pub struct StatInfo {
    pub exists: bool,
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mtime: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<usize>,
}

pub fn stat(root: &Path, rel: &str) -> StatInfo {
    let Ok((_, p)) = resolve(root, rel) else { return StatInfo::default() };
    let Ok(md) = fs::metadata(&p) else { return StatInfo::default() };
    let mtime = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs());
    if md.is_dir() {
        let children = fs::read_dir(&p).map(|it| it.flatten().count()).ok();
        StatInfo { exists: true, is_dir: true, size: None, mtime, children }
    } else {
        StatInfo { exists: true, is_dir: false, size: Some(md.len()), mtime, children: None }
    }
}

/// The top-level keys of a secrets file — names only, never the values (the hover tip says
/// whether the key exists, and a secret must not leave the server in a tip).
pub fn secret_keys(root: &Path, rel: &str) -> Vec<String> {
    let Ok((_, p)) = resolve(root, rel) else { return Vec::new() };
    let Ok(bytes) = fs::read(&p) else { return Vec::new() };
    let Ok(text) = String::from_utf8(bytes) else { return Vec::new() };
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        if line.starts_with(char::is_whitespace) || line.trim().is_empty() || line.trim_start().starts_with('#') {
            continue;
        }
        if let Some((k, _)) = line.split_once(':') {
            let k = k.trim().trim_matches('"').trim_matches('\'');
            if !k.is_empty() {
                out.push(k.to_string());
            }
        }
    }
    out
}

pub fn read(root: &Path, rel: &str) -> Result<String, ApiError> {
    let (_, p) = resolve(root, rel)?;
    if p.is_dir() {
        return Err(ApiError::new("bad_request"));
    }
    let name = p.file_name().unwrap_or_default().to_string_lossy();
    if !has_text_ext(&name) {
        return Err(ApiError::new("not_text"));
    }
    let bytes = fs::read(&p).map_err(|_| ApiError::new("not_found"))?;
    String::from_utf8(bytes).map_err(|_| ApiError::new("not_text"))
}

/// Atomic write: a temporary file next to it, then rename.
pub fn write(root: &Path, rel: &str, text: &str) -> Result<(), ApiError> {
    let (rel, p) = resolve(root, rel)?;
    if rel.is_empty() || p.is_dir() {
        return Err(ApiError::new("bad_request"));
    }
    let name = p.file_name().unwrap_or_default().to_string_lossy();
    if !has_text_ext(&name) {
        return Err(ApiError::new("not_text"));
    }
    let dir = p.parent().ok_or_else(|| ApiError::new("bad_request"))?;
    let tmp = dir.join(format!(".facilis-tmp-{}", std::process::id()));
    fs::write(&tmp, text).map_err(|_| ApiError::new("io"))?;
    // rename creates the file with the umask, so restore the original mode (secrets.yaml 600 and so on)
    if let Ok(md) = fs::metadata(&p) {
        let _ = fs::set_permissions(&tmp, md.permissions());
    }
    fs::rename(&tmp, &p).map_err(|_| ApiError::new("io"))?;
    Ok(())
}

pub fn mkdir(root: &Path, rel: &str) -> Result<(), ApiError> {
    let (rel, p) = resolve(root, rel)?;
    if rel.is_empty() {
        return Err(ApiError::new("bad_request"));
    }
    if p.exists() {
        return Err(ApiError::new("exists"));
    }
    fs::create_dir(&p).map_err(|_| ApiError::new("io"))
}

pub fn rename(root: &Path, from: &str, to: &str) -> Result<(), ApiError> {
    let (_, src) = resolve(root, from)?;
    let (to_rel, dst) = resolve(root, to)?;
    if to_rel.is_empty() || !src.exists() {
        return Err(ApiError::new("not_found"));
    }
    if dst.exists() {
        return Err(ApiError::new("exists"));
    }
    if !src.is_dir() {
        let name = dst.file_name().unwrap_or_default().to_string_lossy();
        if !has_text_ext(&name) {
            return Err(ApiError::new("not_text"));
        }
    }
    fs::rename(&src, &dst).map_err(|_| ApiError::new("io"))
}

pub fn delete(root: &Path, rel: &str) -> Result<(), ApiError> {
    let (rel, p) = resolve(root, rel)?;
    if rel.is_empty() {
        return Err(ApiError::new("denied"));
    }
    if !p.exists() {
        return Err(ApiError::new("not_found"));
    }
    if p.is_dir() {
        fs::remove_dir(&p).map_err(|_| ApiError::new("not_empty"))
    } else {
        fs::remove_file(&p).map_err(|_| ApiError::new("io"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        fs::create_dir_all(d.path().join("packages")).unwrap();
        fs::write(d.path().join("configuration.yaml"), "homeassistant:\n").unwrap();
        fs::write(d.path().join("packages/a.yaml"), "x: 1\n").unwrap();
        fs::write(d.path().join("image.png"), [0u8, 1, 2]).unwrap();
        fs::create_dir_all(d.path().join(".storage")).unwrap();
        fs::write(d.path().join(".storage/core"), "{}").unwrap();
        fs::write(d.path().join("home-assistant_v2.db"), "x").unwrap();
        fs::write(d.path().join("secrets.yaml"), "k: v\n").unwrap();
        d
    }

    #[test]
    fn rejects_traversal_and_absolute() {
        let d = setup();
        assert_eq!(resolve(d.path(), "../etc/passwd").unwrap_err().code, "denied");
        assert_eq!(resolve(d.path(), "/etc/passwd").unwrap_err().code, "denied");
        assert_eq!(resolve(d.path(), "packages/../../x").unwrap_err().code, "denied");
        assert_eq!(resolve(d.path(), "a\\b").unwrap_err().code, "denied");
    }

    #[test]
    fn rejects_hidden_and_excluded() {
        let d = setup();
        assert_eq!(resolve(d.path(), ".storage/core").unwrap_err().code, "denied");
        assert_eq!(resolve(d.path(), "home-assistant_v2.db").unwrap_err().code, "denied");
    }

    #[test]
    fn symlink_outside_is_denied() {
        let d = setup();
        let out = tempfile::tempdir().unwrap();
        fs::write(out.path().join("x.yaml"), "a: 1\n").unwrap();
        std::os::unix::fs::symlink(out.path().join("x.yaml"), d.path().join("link.yaml")).unwrap();
        assert_eq!(read(d.path(), "link.yaml").unwrap_err().code, "denied");
    }

    #[test]
    fn symlink_to_excluded_is_denied() {
        let d = setup();
        std::os::unix::fs::symlink(d.path().join(".storage/core"), d.path().join("peek.yaml")).unwrap();
        assert_eq!(read(d.path(), "peek.yaml").unwrap_err().code, "denied");
        assert_eq!(write(d.path(), "peek.yaml", "x: 1\n").unwrap_err().code, "denied");
        std::os::unix::fs::symlink(d.path().join(".storage"), d.path().join("pkg2")).unwrap();
        assert_eq!(list(d.path(), "pkg2").unwrap_err().code, "denied");
        // dangling symlink: the target is missing, and reading or writing "through the link" is refused anyway
        std::os::unix::fs::symlink(d.path().join(".storage/nope"), d.path().join("dangling.yaml")).unwrap();
        assert_eq!(read(d.path(), "dangling.yaml").unwrap_err().code, "denied");
        assert_eq!(write(d.path(), "dangling.yaml", "x: 1\n").unwrap_err().code, "denied");
    }

    #[test]
    fn write_keeps_file_mode() {
        use std::os::unix::fs::PermissionsExt;
        let d = setup();
        let f = d.path().join("secrets.yaml");
        fs::set_permissions(&f, fs::Permissions::from_mode(0o600)).unwrap();
        write(d.path(), "secrets.yaml", "k: v3\n").unwrap();
        let mode = fs::metadata(&f).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "mode {:o}", mode);
    }

    #[test]
    fn service_filter_is_not_substring() {
        // names Home Assistant loads as ordinary packages (include_dir_named) are shown and reachable
        for rel in ["packages/foo.logic.yaml", "packages/my.db-notes.yaml", "arch.tar.yaml", "x.logic.yaml"] {
            assert!(!is_excluded_rel(rel), "{rel} must be visible");
            assert!(!is_excluded_rel(&rel.replace('/', "_")));
        }
        // real service files stay hidden
        for rel in [
            "home-assistant_v2.db",
            "home-assistant_v2.db-wal",
            "home-assistant_v2.db-shm",
            "home-assistant.log",
            "home-assistant.log.1",
            "home-assistant.log.fault",
            "www/backup.tar",
            ".storage/core",
            "www/community/x.js",
            "tts/voice.mp3",
            "image/pic.png",
            "deps/lib.py",
            "__pycache__/a.pyc",
        ] {
            assert!(is_excluded_rel(rel), "{rel} must be excluded");
        }
    }

    #[test]
    fn tree_shows_dot_names_in_yaml() {
        let d = setup();
        fs::write(d.path().join("packages/foo.logic.yaml"), "a: 1\n").unwrap();
        fs::write(d.path().join("packages/my.db-notes.yaml"), "b: 2\n").unwrap();
        let names: Vec<String> = list(d.path(), "packages").unwrap().into_iter().map(|e| e.name).collect();
        assert!(names.contains(&"foo.logic.yaml".to_string()), "{names:?}");
        assert!(names.contains(&"my.db-notes.yaml".to_string()), "{names:?}");
        // and are read and written as ordinary files
        assert_eq!(read(d.path(), "packages/foo.logic.yaml").unwrap(), "a: 1\n");
        write(d.path(), "packages/my.db-notes.yaml", "b: 3\n").unwrap();
        assert_eq!(read(d.path(), "packages/my.db-notes.yaml").unwrap(), "b: 3\n");
    }

    #[test]
    fn tree_hides_service_and_binaries() {
        let d = setup();
        let names: Vec<String> = list(d.path(), "").unwrap().into_iter().map(|e| e.name).collect();
        assert!(names.contains(&"packages".to_string()));
        assert!(names.contains(&"configuration.yaml".to_string()));
        assert!(!names.contains(&"image.png".to_string()));
        assert!(!names.contains(&".storage".to_string()));
        assert!(!names.contains(&"home-assistant_v2.db".to_string()));
    }

    #[test]
    fn tree_lists_nested() {
        let d = setup();
        let l = list(d.path(), "packages").unwrap();
        assert_eq!(l, vec![Entry { name: "a.yaml".into(), is_dir: false }]);
    }

    #[test]
    fn read_write_roundtrip() {
        let d = setup();
        assert_eq!(read(d.path(), "secrets.yaml").unwrap(), "k: v\n");
        write(d.path(), "secrets.yaml", "k: v2\n").unwrap();
        assert_eq!(read(d.path(), "secrets.yaml").unwrap(), "k: v2\n");
        write(d.path(), "packages/new.yaml", "n: 1\n").unwrap();
        assert_eq!(read(d.path(), "packages/new.yaml").unwrap(), "n: 1\n");
    }

    #[test]
    fn non_text_and_bad_utf8_rejected() {
        let d = setup();
        assert_eq!(read(d.path(), "image.png").unwrap_err().code, "not_text");
        fs::write(d.path().join("bad.txt"), [0xff, 0xfe, 0x00]).unwrap();
        assert_eq!(read(d.path(), "bad.txt").unwrap_err().code, "not_text");
        assert_eq!(write(d.path(), "image.png", "x").unwrap_err().code, "not_text");
    }

    #[test]
    fn mkdir_rename_delete() {
        let d = setup();
        mkdir(d.path(), "packages/sub").unwrap();
        assert!(d.path().join("packages/sub").is_dir());
        assert_eq!(mkdir(d.path(), "packages/sub").unwrap_err().code, "exists");
        rename(d.path(), "packages/a.yaml", "packages/sub/b.yaml").unwrap();
        assert!(d.path().join("packages/sub/b.yaml").exists());
        assert_eq!(rename(d.path(), "packages/sub/b.yaml", "packages/sub/b.png").unwrap_err().code, "not_text");
        delete(d.path(), "packages/sub/b.yaml").unwrap();
        assert!(!d.path().join("packages/sub/b.yaml").exists());
        assert_eq!(delete(d.path(), "packages/sub/../../x.yaml").unwrap_err().code, "denied");
        assert_eq!(delete(d.path(), "").unwrap_err().code, "denied");
    }

    #[test]
    fn delete_non_empty_dir_fails() {
        let d = setup();
        assert_eq!(delete(d.path(), "packages").unwrap_err().code, "not_empty");
    }

    #[test]
    fn tree_excludes_www_community_logs_and_srv_dirs() {
        let d = setup();
        for p in ["www/community", "www/other", "zigbee2mqtt", "__pycache__", "deps", "tts", "image"] {
            fs::create_dir_all(d.path().join(p)).unwrap();
        }
        for p in ["www/community/x.js", "www/other/a.js", "zigbee2mqtt/a.yaml", "deps/x.py", "tts/x.txt", "image/x.yaml", "x.log", "x.log.1", "x.tar"] {
            fs::write(d.path().join(p), "x").unwrap();
        }
        let top: Vec<String> = list(d.path(), "").unwrap().into_iter().map(|e| e.name).collect();
        assert!(top.contains(&"www".to_string()));
        assert!(!top.contains(&"__pycache__".to_string()));
        assert!(!top.contains(&"deps".to_string()) && !top.contains(&"tts".to_string()) && !top.contains(&"image".to_string()));
        assert!(!top.contains(&"x.log".to_string()) && !top.contains(&"x.log.1".to_string()));
        assert!(!top.contains(&"x.tar".to_string()));
        let www: Vec<String> = list(d.path(), "www").unwrap().into_iter().map(|e| e.name).collect();
        assert_eq!(www, vec!["other"]);
        assert!(list(d.path(), "www/other").unwrap().iter().any(|e| e.name == "a.js"));
        assert_eq!(list(d.path(), "www/community").unwrap_err().code, "denied");
        assert_eq!(read(d.path(), "x.log").unwrap_err().code, "denied");
    }

    #[test]
    fn tree_sorts_dirs_before_files_by_name() {
        let d = setup();
        for n in ["b.yaml", "a.yaml"] {
            fs::write(d.path().join(n), "x: 1\n").unwrap();
        }
        fs::create_dir_all(d.path().join("zz")).unwrap();
        let got: Vec<(String, bool)> = list(d.path(), "").unwrap().into_iter().map(|e| (e.name, e.is_dir)).collect();
        let dirs: Vec<&String> = got.iter().filter(|x| x.1).map(|x| &x.0).collect();
        let rest: Vec<&String> = got.iter().filter(|x| !x.1).map(|x| &x.0).collect();
        assert!(dirs.contains(&&"zz".to_string()));
        assert!(rest.windows(2).all(|w| w[0] <= w[1]), "files sorted: {rest:?}");
        assert_eq!(got[0].1, true, "dirs first");
    }

    #[test]
    fn read_dir_is_bad_request() {
        let d = setup();
        assert_eq!(read(d.path(), "packages").unwrap_err().code, "bad_request");
    }

    #[test]
    fn stat_reports_existence_size_and_folder() {
        let d = setup();
        let f = stat(d.path(), "secrets.yaml");
        assert!(f.exists && !f.is_dir);
        assert_eq!(f.size, Some(5), "k: v\\n");
        assert!(f.mtime.is_some());
        assert_eq!(f.children, None);
        let dir = stat(d.path(), "packages");
        assert!(dir.exists && dir.is_dir);
        assert_eq!(dir.size, None);
        assert_eq!(dir.children, Some(1));
        // a missing path, an excluded one and one outside the root are all "no such thing"
        for p in ["nope.yaml", ".storage/core", "../etc/passwd", "home-assistant_v2.db"] {
            let s = stat(d.path(), p);
            assert!(!s.exists, "{p} must not exist");
            assert_eq!(s.is_dir, false);
        }
    }

    #[test]
    fn symlink_dir_into_excluded_refuses_new_paths() {
        // pkg2 -> .storage: a new file, folder or renamed file must not land in an excluded path
        let d = setup();
        std::os::unix::fs::symlink(d.path().join(".storage"), d.path().join("pkg2")).unwrap();
        assert_eq!(write(d.path(), "pkg2/injected.yaml", "pwn: 1\n").unwrap_err().code, "denied");
        assert_eq!(mkdir(d.path(), "pkg2/sub").unwrap_err().code, "denied");
        assert_eq!(rename(d.path(), "packages/a.yaml", "pkg2/moved.yaml").unwrap_err().code, "denied");
        // and nothing appeared through the link
        assert!(!d.path().join(".storage/injected.yaml").exists());
        assert!(!d.path().join(".storage/sub").exists());
        assert!(d.path().join("packages/a.yaml").exists(), "the source stayed in place");
        // an ordinary folder through a symlink is still writable
        std::fs::create_dir_all(d.path().join("real")).unwrap();
        std::os::unix::fs::symlink(d.path().join("real"), d.path().join("linked")).unwrap();
        write(d.path(), "linked/ok.yaml", "a: 1\n").unwrap();
        assert!(d.path().join("real/ok.yaml").exists());
    }

    #[test]
    fn secret_keys_are_names_only() {
        let d = setup();
        fs::write(d.path().join("secrets.yaml"), "# comment\napi_key: super-secret\n  nested: x\n'quoted': 1\nempty:\n").unwrap();
        let keys = secret_keys(d.path(), "secrets.yaml");
        assert_eq!(keys, vec!["api_key".to_string(), "quoted".to_string(), "empty".to_string()]);
        assert!(!keys.iter().any(|k| k.contains("super")), "values never appear");
        assert!(secret_keys(d.path(), "missing.yaml").is_empty());
        assert!(secret_keys(d.path(), "../secrets.yaml").is_empty());
    }
}
