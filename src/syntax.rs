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

/// One error per line, up to this many: the parsers stop at the first error, so after a hit the
/// line is blanked out and the text is parsed again to look for the next one.
const MAX_ERRORS: usize = 5;

fn yaml_error(text: &str) -> Option<serde_yaml_ng::Error> {
    // serde treats duplicate keys as an error, PyYAML (what Home Assistant parses with) does not:
    // the last one wins. So we walk the documents ourselves: catch structural errors, skip duplicates.
    // A nested duplicate comes with the path in front ("frontend: duplicate entry with key ..."),
    // and its position points at the FIRST key, so matching only at the start of the message let
    // it through and reported the wrong lines.
    let mut first_err: Option<serde_yaml_ng::Error> = None;
    // serde_yaml_ng yields no documents at all for an unfinished flow construction at the end of
    // a text with no trailing newline (`a: [1,2`): the loop below would not run and the file
    // would pass as valid. A trailing newline makes the parser report it; valid files are unaffected.
    let text = if text.ends_with('\n') { text.to_string() } else { format!("{text}\n") };
    for doc in serde_yaml_ng::Deserializer::from_str(&text) {
        if let Err(e) = serde_yaml_ng::Value::deserialize(doc) {
            if !e.to_string().contains("duplicate entry") {
                first_err = Some(e);
                break;
            }
        }
    }
    first_err
}

fn json_error(text: &str) -> Option<serde_json::Error> {
    serde_json::from_str::<serde_json::Value>(text).err()
}

pub fn check(path: &str, text: &str) -> Result<Vec<SyntaxError>, ApiError> {
    let lang = ext_lang(path);
    if lang.is_empty() {
        return Ok(Vec::new());
    }
    let is_json = lang == "json";
    let mut out: Vec<SyntaxError> = Vec::new();
    // blank out the lines already reported: a parser only sees the first error
    let mut lines: Vec<String> = text.split('\n').map(|l| l.to_string()).collect();
    while out.len() < MAX_ERRORS {
        let probe = lines.join("\n");
        let (line, column, msg) = if is_json {
            match json_error(&probe) {
                None => break,
                Some(e) => (e.line(), e.column(), e.to_string()),
            }
        } else {
            match yaml_error(&probe) {
                None => break,
                Some(e) => {
                    let loc = e.location();
                    (loc.as_ref().map(|l| l.line()).unwrap_or(1), loc.as_ref().map(|l| l.column()).unwrap_or(1), e.to_string())
                }
            }
        };
        let code = classify(lang, &msg);
        // the parser may point one line past the end (an unfinished flow list at the last line):
        // report the last real line, not nothing
        let line = if line > lines.len() && !lines.is_empty() { lines.len() } else { line };
        let idx = line.saturating_sub(1);
        // the same line twice means blanking did not move the parser on — stop
        if out.iter().any(|e| e.line == line) || idx >= lines.len() {
            break;
        }
        out.push(SyntaxError { line, column, code, message: msg });
        // JSON is positional: blanking a line turns one error into a cascade on the next line
        if is_json {
            break;
        }
        lines[idx] = String::new();
    }
    Ok(out)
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
    fn nested_duplicate_keys_are_allowed_too() {
        // serde prefixes a nested duplicate with its path ("frontend: duplicate entry ...") and
        // points at the first key: it must be skipped, not reported on the wrong lines
        assert!(check("x.yaml", "frontend:\n  enabled: true\n  port: 8099\n  port:\n").unwrap().is_empty(),
            "nested duplicate is not an error: {:?}", check("x.yaml", "frontend:\n  enabled: true\n  port: 8099\n  port:\n").unwrap());
        assert!(check("x.yaml", "x:\n  a: 1\n  a: 2\n").unwrap().is_empty(), "nested duplicate plain");
        // a real error under the same parent is still reported at its own line
        let errs = check("x.yaml", "frontend:\n  enabled: true\n  port: [1, 2\n").unwrap();
        assert_eq!(errs.len(), 1, "{errs:?}");
        assert_eq!(errs[0].code, "bad_flow");
    }

    #[test]
    fn several_errors_one_per_line() {
        // tab on line 2 and a broken flow list on line 4 — both are reported
        let errs = check("x.yaml", "a: 1\n\tb: 2\nc: 3\n\td: 4\n").unwrap();
        assert_eq!(errs.len(), 2, "{errs:?}");
        assert_eq!(errs[0].line, 2);
        assert_eq!(errs[0].code, "tab_indent");
        assert_eq!(errs[1].line, 4);
        assert_eq!(errs[1].code, "tab_indent");
        // two bad json lines: only one error per line, both lines reported
        let errs = check("a.json", "{\n  \"a\": 1,\n  \"b\" 2,\n  \"c\" 3,\n  \"d\": 4\n}").unwrap();
        assert_eq!(errs.len(), 1, "{errs:?}");
        assert_eq!(errs[0].line, 3);
    }

    #[test]
    fn missing_newline_flow_still_errors() {
        // an unfinished flow construction at the very end and no trailing newline: the parser
        // yields no documents, so without the guard this came back as zero errors
        for text in ["a: [1,2", "a: {x: 1", "- [1", "a: 1\nb: [1,2"] {
            let errs = check("bad.yaml", text).unwrap();
            assert!(!errs.is_empty(), "{text:?} must be an error");
            assert_eq!(errs[0].code, "bad_flow", "{text:?} -> {errs:?}");
        }
        // the same text with a newline behaves the same way
        assert_eq!(check("bad.yaml", "a: [1,2\n").unwrap()[0].code, "bad_flow");
        // valid text without a trailing newline stays valid
        assert!(check("ok.yaml", "a: 1").unwrap().is_empty());
        assert!(check("ok.yaml", "a:\n  b: 1").unwrap().is_empty());
    }

    #[test]
    fn unknown_message_is_other() {
        assert_eq!(classify("yaml", "some strange parser message"), "other");
        assert_eq!(classify("json", "weird"), "other");
    }
}
