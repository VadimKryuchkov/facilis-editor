use serde::Serialize;

use crate::fs::ApiError;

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
            eprintln!("check_config: {e}");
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
            eprintln!("apply {svc}: {e}");
            match e {
                ureq::Error::Status(_, _) => ApiError::new("check_failed"),
                _ => ApiError::new("check_unavailable"),
            }
        })?;
    Ok(())
}

/// GET <base>/states with SUPERVISOR_TOKEN → the list of entity_id values (for autocompletion).
pub fn states(base_url: &str, token: &str) -> Result<Vec<String>, ApiError> {
    if token.is_empty() {
        return Err(ApiError::new("check_unavailable"));
    }
    let url = format!("{}/states", base_url.trim_end_matches('/'));
    let resp = ureq::get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .timeout(std::time::Duration::from_secs(20))
        .call()
        .map_err(|e| {
            eprintln!("states: {e}");
            match e {
                ureq::Error::Status(_, _) => ApiError::new("check_failed"),
                _ => ApiError::new("check_unavailable"),
            }
        })?;
    let body: serde_json::Value = resp.into_json().map_err(|_| ApiError::new("check_failed"))?;
    let mut out: Vec<String> = body
        .as_array()
        .ok_or_else(|| ApiError::new("check_failed"))?
        .iter()
        .filter_map(|v| v.get("entity_id").and_then(|x| x.as_str()).map(|x| x.to_string()))
        .collect();
    out.sort();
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
        let base = serve_once("200 OK", r#"[{"entity_id":"sensor.b"},{"entity_id":"light.a"},{"foo":1}]"#);
        let ids = states(&base, "tok").unwrap();
        assert_eq!(ids, vec!["light.a".to_string(), "sensor.b".to_string()]);
    }

    #[test]
    fn states_without_token_is_unavailable() {
        assert_eq!(states("http://127.0.0.1:1", "").unwrap_err().code, "check_unavailable");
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
