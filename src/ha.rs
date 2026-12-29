use serde::Serialize;

use crate::fs::ApiError;
use crate::log;

#[derive(Debug, Serialize, PartialEq)]
pub struct CheckResult {
    pub result: String,
    pub errors: Option<String>,
    pub warnings: Option<String>,
}

/// POST http://supervisor/core/api/config/core/check_config with SUPERVISOR_TOKEN.
pub fn check_config(base_url: &str, token: &str) -> Result<CheckResult, ApiError> {
    if token.is_empty() {
        return Err(ApiError::new("check_unavailable"));
    }
    let url = format!("{}/config/core/check_config", base_url.trim_end_matches('/'));
    let resp = ureq::post(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .set("Content-Type", "application/json")
        .timeout(std::time::Duration::from_secs(30))
        .send_string("{}")
        .map_err(|e| {
            log::warn(&format!("check_config: {e}"));
            match e {
                ureq::Error::Status(_, _) => ApiError::new("check_failed"),
                _ => ApiError::new("check_unavailable"),
            }
        })?;
    let body: serde_json::Value = resp.into_json().map_err(|_| ApiError::new("check_failed"))?;
    let s = |k: &str| body.get(k).and_then(|v| v.as_str()).map(|v| v.to_string());
    Ok(CheckResult {
        result: s("result").unwrap_or_else(|| "unknown".into()),
        errors: s("errors"),
        warnings: s("warnings"),
    })
}

/// Apply the Home Assistant configuration: the homeassistant.reload_all service (no restart) or
/// homeassistant.restart (full). Goes through the Core API with the same token (homeassistant_api).
pub fn apply(base_url: &str, token: &str, mode: &str) -> Result<(), ApiError> {
    let svc = match mode {
        "reload" => "reload_all",
        "restart" => "restart",
        _ => return Err(ApiError::new("bad_request")),
    };
    if token.is_empty() {
        return Err(ApiError::new("check_unavailable"));
    }
    let url = format!("{}/services/homeassistant/{svc}", base_url.trim_end_matches('/'));
    ureq::post(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .set("Content-Type", "application/json")
        .timeout(std::time::Duration::from_secs(60))
        .send_string("{}")
        .map_err(|e| {
            log::warn(&format!("apply {svc}: {e}"));
            match e {
                ureq::Error::Status(_, _) => ApiError::new("check_failed"),
                _ => ApiError::new("check_unavailable"),
            }
        })?;
    Ok(())
}

/// What the live Home Assistant WebSocket API knows: every service name and the trigger and
/// condition platforms (new-style names like `light.turned_on` included) of the installed version.
/// `service_desc` carries the one-line service description HA sends in get_services (for the
/// hover tip) — only services that have one.
#[derive(Debug, Serialize, PartialEq, Default)]
pub struct HaLists {
    pub services: Vec<String>,
    pub triggers: Vec<String>,
    pub conditions: Vec<String>,
    pub service_desc: std::collections::BTreeMap<String, String>,
}

/// The WebSocket URL next to the REST base: `http://host/core/api` -> `ws://host/core/api/websocket`
/// (the Supervisor proxy serves both `/core/api/websocket` and `/core/websocket`).
fn ws_url(base_url: &str) -> String {
    let b = base_url.trim_end_matches('/');
    if let Some(rest) = b.strip_prefix("http://") {
        format!("ws://{rest}/websocket")
    } else if let Some(rest) = b.strip_prefix("https://") {
        format!("wss://{rest}/websocket")
    } else {
        format!("{b}/websocket")
    }
}

/// One WebSocket round trip: auth, get_services, trigger_platforms/subscribe,
/// condition_platforms/subscribe; read until all three answers arrived (5 s deadline).
pub fn lists(base_url: &str, token: &str) -> Result<HaLists, ApiError> {
    use tungstenite::{connect, Message};
    if token.is_empty() {
        return Err(ApiError::new("check_unavailable"));
    }
    let url = ws_url(base_url);
    let (mut ws, _) = connect(url.as_str()).map_err(|e| {
        log::warn(&format!("ws connect {url}: {e}"));
        ApiError::new("check_unavailable")
    })?;
    if let tungstenite::stream::MaybeTlsStream::Plain(s) = ws.get_mut() {
        let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(5)));
    }
    let mut out = HaLists::default();
    let mut authed = false;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(6);
    while std::time::Instant::now() < deadline {
        let txt = match ws.read() {
            Ok(Message::Text(t)) => t.to_string(),
            Ok(Message::Close(_)) | Err(_) => break,
            Ok(_) => continue,
        };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&txt) else { continue };
        match v.get("type").and_then(|x| x.as_str()).unwrap_or("") {
            "auth_required" => {
                let _ = ws.send(Message::Text(format!(r#"{{"type":"auth","access_token":"{token}"}}"#).into()));
            }
            "auth_ok" => {
                authed = true;
                let _ = ws.send(Message::Text(r#"{"id":1,"type":"get_services"}"#.into()));
                let _ = ws.send(Message::Text(r#"{"id":2,"type":"trigger_platforms/subscribe"}"#.into()));
                let _ = ws.send(Message::Text(r#"{"id":3,"type":"condition_platforms/subscribe"}"#.into()));
            }
            "auth_invalid" => return Err(ApiError::new("check_failed")),
            "result" => {
                if v.get("id").and_then(|x| x.as_u64()) == Some(1) {
                    if let Some(map) = v.get("result").and_then(|x| x.as_object()) {
                        for (domain, svcs) in map {
                            if let Some(o) = svcs.as_object() {
                                for (name, svc) in o {
                                    out.services.push(format!("{domain}.{name}"));
                                    if let Some(d) = svc.get("description").and_then(|x| x.as_str()) {
                                        let d = d.trim();
                                        if !d.is_empty() {
                                            out.service_desc.insert(format!("{domain}.{name}"), d.to_string());
                                        }
                                    }
                                }
                            }
                        }
                        out.services.sort();
                    }
                }
            }
            "event" => {
                let id = v.get("id").and_then(|x| x.as_u64());
                let keys: Vec<String> = v.get("event").and_then(|x| x.as_object()).map(|o| o.keys().cloned().collect()).unwrap_or_default();
                match id {
                    Some(2) => { out.triggers = keys; out.triggers.sort(); }
                    Some(3) => { out.conditions = keys; out.conditions.sort(); }
                    _ => {}
                }
                if !out.triggers.is_empty() && !out.conditions.is_empty() && !out.services.is_empty() {
                    break;
                }
            }
            _ => {}
        }
    }
    if !authed {
        return Err(ApiError::new("check_failed"));
    }
    Ok(out)
}

/// The compact state of one entity for the hover tip: what it is right now, its friendly name,
/// its unit and when it last changed. Never the full attribute map — the tip needs one line.
#[derive(Debug, Serialize, PartialEq, Clone, Default)]
pub struct EntityState {
    pub state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub changed: Option<String>,
}

#[derive(Debug, Serialize, PartialEq, Default)]
pub struct StatesInfo {
    pub entities: Vec<String>,
    pub states: std::collections::BTreeMap<String, EntityState>,
}

fn one_line(s: &str, max: usize) -> String {
    let t = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() <= max {
        t
    } else {
        let mut out: String = t.chars().take(max).collect();
        out.push('…');
        out
    }
}

/// GET <base>/states with SUPERVISOR_TOKEN → the entity ids (for autocompletion) and the compact
/// state of each entity (for the hover tip).
pub fn states(base_url: &str, token: &str) -> Result<StatesInfo, ApiError> {
    if token.is_empty() {
        return Err(ApiError::new("check_unavailable"));
    }
    let url = format!("{}/states", base_url.trim_end_matches('/'));
    let resp = ureq::get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .timeout(std::time::Duration::from_secs(20))
        .call()
        .map_err(|e| {
            log::warn(&format!("states: {e}"));
            match e {
                ureq::Error::Status(_, _) => ApiError::new("check_failed"),
                _ => ApiError::new("check_unavailable"),
            }
        })?;
    let body: serde_json::Value = resp.into_json().map_err(|_| ApiError::new("check_failed"))?;
    let mut out = StatesInfo::default();
    for v in body.as_array().ok_or_else(|| ApiError::new("check_failed"))? {
        let Some(id) = v.get("entity_id").and_then(|x| x.as_str()) else { continue };
        let st = v.get("state").and_then(|x| x.as_str()).unwrap_or("");
        let attrs = v.get("attributes");
        let s = |k: &str| attrs.and_then(|a| a.get(k)).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
        out.states.insert(
            id.to_string(),
            EntityState {
                state: one_line(st, 80),
                name: s("friendly_name").map(|x| one_line(&x, 80)),
                unit: s("unit_of_measurement").map(|x| one_line(&x, 24)),
                changed: v.get("last_changed").and_then(|x| x.as_str()).map(|x| x.to_string()),
            },
        );
        out.entities.push(id.to_string());
    }
    out.entities.sort();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    fn serve_once(status: &str, body: &'static str) -> String {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let status = status.to_string();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut buf = [0u8; 2048];
            let _ = s.read(&mut buf);
            let resp = format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len());
            let _ = s.write_all(resp.as_bytes());
        });
        format!("http://{addr}/api")
    }

    #[test]
    fn valid_and_invalid() {
        let base = serve_once("200 OK", r#"{"result":"valid","errors":null,"warnings":null}"#);
        let r = check_config(&base, "tok").unwrap();
        assert_eq!(r.result, "valid");
        assert!(r.errors.is_none());

        let base = serve_once("200 OK", r#"{"result":"invalid","errors":"bad yaml","warnings":"w"}"#);
        let r = check_config(&base, "tok").unwrap();
        assert_eq!(r.result, "invalid");
        assert_eq!(r.errors.as_deref(), Some("bad yaml"));
    }

    #[test]
    fn no_token_is_unavailable() {
        assert_eq!(check_config("http://127.0.0.1:1/api", "").unwrap_err().code, "check_unavailable");
    }

    #[test]
    fn http_error_is_check_failed() {
        let base = serve_once("500 Internal Server Error", r#"{"message":"boom"}"#);
        assert_eq!(check_config(&base, "tok").unwrap_err().code, "check_failed");
    }

    #[test]
    fn unreachable_is_unavailable() {
        assert_eq!(check_config("http://127.0.0.1:1/api", "tok").unwrap_err().code, "check_unavailable");
    }

    #[test]
    fn states_parses_entity_ids() {
        let base = serve_once("200 OK", r#"[{"entity_id":"sensor.b","state":"21.5","attributes":{"friendly_name":"Temp","unit_of_measurement":"°C"},"last_changed":"2026-12-27T10:00:00+00:00"},{"entity_id":"light.a","state":"on","attributes":{}},{"foo":1}]"#);
        let info = states(&base, "tok").unwrap();
        assert_eq!(info.entities, vec!["light.a".to_string(), "sensor.b".to_string()]);
        let s = &info.states["sensor.b"];
        assert_eq!(s.state, "21.5");
        assert_eq!(s.name.as_deref(), Some("Temp"));
        assert_eq!(s.unit.as_deref(), Some("°C"));
        assert_eq!(s.changed.as_deref(), Some("2026-12-27T10:00:00+00:00"));
        // an entity without attributes still has a state, and no name/unit
        let l = &info.states["light.a"];
        assert_eq!(l.state, "on");
        assert!(l.name.is_none() && l.unit.is_none() && l.changed.is_none());
    }

    #[test]
    fn state_text_is_one_line_and_capped() {
        assert_eq!(one_line("  a\n  b\tc ", 20), "a b c");
        let long = "x".repeat(200);
        let capped = one_line(&long, 80);
        assert_eq!(capped.chars().count(), 81, "80 chars plus the ellipsis");
        assert!(capped.ends_with('…'));
    }

    #[test]
    fn states_without_token_is_unavailable() {
        assert_eq!(states("http://127.0.0.1:1", "").unwrap_err().code, "check_unavailable");
    }

    #[test]
    fn ws_url_is_next_to_the_rest_base() {
        assert_eq!(ws_url("http://172.30.32.2/core/api"), "ws://172.30.32.2/core/api/websocket");
        assert_eq!(ws_url("https://h.example/core/api/"), "wss://h.example/core/api/websocket");
        assert_eq!(ws_url("http://supervisor/core"), "ws://supervisor/core/websocket");
    }

    #[test]
    fn lists_without_token_is_unavailable() {
        assert_eq!(lists("http://127.0.0.1:1/api", "").unwrap_err().code, "check_unavailable");
    }

    #[test]
    fn lists_from_a_dead_socket_is_unavailable() {
        assert_eq!(lists("http://127.0.0.1:1/api", "tok").unwrap_err().code, "check_unavailable");
    }

    #[test]
    fn apply_posts_service_and_checks_mode() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = l.local_addr().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut buf = [0u8; 4096];
            let n = s.read(&mut buf).unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            tx.send(req.split(' ').nth(1).unwrap_or("").to_string()).unwrap();
            let body = "[]";
            let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len());
            let _ = s.write_all(resp.as_bytes());
        });
        let base = format!("http://{addr}/api");
        apply(&base, "tok", "reload").unwrap();
        assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap(), "/api/services/homeassistant/reload_all");
        assert_eq!(apply(&base, "tok", "nope").unwrap_err().code, "bad_request");
        assert_eq!(apply("http://127.0.0.1:1/api", "", "reload").unwrap_err().code, "check_unavailable");
    }
}
