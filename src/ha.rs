use serde::Serialize;

use crate::fs::ApiError;

#[derive(Debug, Serialize, PartialEq)]
pub struct CheckResult {
    pub result: String,
    pub errors: Option<String>,
    pub warnings: Option<String>,
}

/// POST http://supervisor/core/api/config/core/check_config с SUPERVISOR_TOKEN.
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
}
