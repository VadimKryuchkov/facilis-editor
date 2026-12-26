use serde::de::Deserialize;
use serde::Serialize;

use crate::fs::ApiError;

#[derive(Debug, Serialize, PartialEq)]
pub struct SyntaxError {
    pub line: usize,
    pub column: usize,
    pub code: &'static str,
    pub message: String,
}

/// Classifies a raw parser message into the closed list of codes.
pub fn classify(lang: &str, msg: &str) -> &'static str {
    let m = msg.to_ascii_lowercase();
    if lang == "json" {
        if m.contains("eof while parsing") || m.contains("end of file") {
            return "eof";
        }
        if m.contains("trailing comma") {
            return "bad_json_token";
        }
        if m.contains("expected value") || m.contains("expected ident") || m.contains("expected `:`") || m.contains("expected `,`") || m.contains("key must be a string") {
            return "bad_json_token";
        }
        return "other";
    }
    if m.contains("cannot start any token") || m.contains("found character '\\t'") || m.contains("tabs are not allowed") || m.contains("tab") {
        return "tab_indent";
    }
    if m.contains("mapping values are not allowed") {
        return "mapping_in_value";
    }
    if m.contains("duplicate") {
        return "duplicate_key";
    }
    if m.contains("did not find expected key") || m.contains("expected <block end>") || m.contains("did not find expected node content") {
        return "expected_key";
    }
    if m.contains("did not find expected ',' or ']'") || m.contains("did not find expected ',' or '}'") || m.contains("did not find expected ']'") || m.contains("did not find expected '}'") || m.contains("did not find expected '-' indicator") {
        return "bad_flow";
    }
    if m.contains("did not find expected") || m.contains("unexpected end") {
        return "expected_key";
    }
    "other"
}

pub fn ext_lang(path: &str) -> &'static str {
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "yaml" | "yml" => "yaml",
        "json" => "json",
        _ => "",
    }
}

pub fn check(path: &str, text: &str) -> Result<Vec<SyntaxError>, ApiError> {
    let lang = ext_lang(path);
    if lang.is_empty() {
        return Ok(Vec::new());
    }
    if lang == "json" {
        return Ok(match serde_json::from_str::<serde_json::Value>(text) {
            Ok(_) => Vec::new(),
            Err(e) => vec![SyntaxError {
                line: e.line(),
                column: e.column(),
                code: classify("json", &e.to_string()),
                message: e.to_string(),
            }],
        });
    }
    // serde treats duplicate keys as an error, PyYAML (what Home Assistant parses with) does not:
    // the last one wins. So we walk the documents ourselves: catch structural errors, skip duplicates.
    let mut first_err: Option<serde_yaml_ng::Error> = None;
    for doc in serde_yaml_ng::Deserializer::from_str(text) {
        if let Err(e) = serde_yaml_ng::Value::deserialize(doc) {
            if !e.to_string().starts_with("duplicate entry") {
                first_err = Some(e);
                break;
            }
        }
    }
    if let Some(e) = first_err {
        let loc = e.location();
        let msg = e.to_string();
        return Ok(vec![SyntaxError {
            line: loc.as_ref().map(|l| l.line()).unwrap_or(1),
            column: loc.as_ref().map(|l| l.column()).unwrap_or(1),
            code: classify("yaml", &msg),
            message: msg,
        }]);
    }
    Ok(Vec::new())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valid_yaml_and_json_are_clean() {
        assert!(check("configuration.yaml", "homeassistant:\n  name: x\nlist:\n  - a\n  - b\n").unwrap().is_empty());
        assert!(check("a.json", "{\"a\": [1, 2], \"b\": null}").unwrap().is_empty());
        assert!(check("notes.md", "not: [valid yaml").unwrap().is_empty());
        assert!(check("script.sh", "if then fi").unwrap().is_empty());
    }

    #[test]
    fn bad_yaml_reports_line_and_code() {
        let errs = check("configuration.yaml", "a: 1\nb:\n  c: [1, 2\n").unwrap();
        assert_eq!(errs.len(), 1);
        assert_eq!(errs[0].code, "bad_flow");
        assert!(errs[0].line >= 2, "line {}", errs[0].line);
        assert!(errs[0].column >= 1);
        assert!(!errs[0].message.is_empty());
    }

    #[test]
    fn tab_indent_classified() {
        let errs = check("x.yaml", "a:\n\tb: 1\n").unwrap();
        assert_eq!(errs[0].code, "tab_indent");
        assert_eq!(errs[0].line, 2);
    }

    #[test]
    fn mapping_in_value_classified() {
        let errs = check("x.yaml", "a: b: c\n").unwrap();
        assert_eq!(errs[0].code, "mapping_in_value");
    }

    #[test]
    fn bad_json_reports_position() {
        let errs = check("a.json", "{\n  \"a\": 1,\n}\n").unwrap();
        assert_eq!(errs.len(), 1);
        assert_eq!(errs[0].code, "bad_json_token");
        assert_eq!(errs[0].line, 3);
    }

    #[test]
    fn json_eof_classified() {
        let errs = check("a.json", "{\"a\": 1").unwrap();
        assert_eq!(errs[0].code, "eof");
    }

    #[test]
    fn duplicate_keys_and_multidoc_allowed_like_ha() {
        assert!(check("x.yaml", "a: 1\na: 2\n").unwrap().is_empty(), "duplicates ok as in PyYAML");
        assert!(check("x.yaml", "a: 1\n---\nb: 2\n").unwrap().is_empty(), "multidoc parses");
        // a structural error inside a duplicate is still caught
        assert_eq!(check("x.yaml", "a: 1\na: [1, 2\n").unwrap()[0].code, "bad_flow");
    }

    #[test]
    fn unknown_message_is_other() {
        assert_eq!(classify("yaml", "some strange parser message"), "other");
        assert_eq!(classify("json", "weird"), "other");
    }
}
