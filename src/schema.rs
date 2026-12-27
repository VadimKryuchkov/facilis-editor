//! Config keys of the custom integrations installed in this Home Assistant instance.
//!
//! A third-party integration in `custom_components/<domain>/` has no JSON Schema: its
//! config keys live in a Python voluptuous schema (`config/schema.py`, else `__init__.py`).
//! We read those files and return the same shape as the built-in dictionaries in
//! `web/ha-schema.js`: root keys, nested blocks by path, value kinds, one-line descriptions
//! (taken from the comment above a key). Structure only — no defaults, no validation.

use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

fn consts(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for line in text.lines() {
        let l = line.trim();
        let Some((name, rest)) = l.split_once('=') else { continue };
        let name = name.trim();
        if !name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_') || name.is_empty() {
            continue;
        }
        let rest = rest.trim();
        if let Some(v) = rest.strip_prefix('"').and_then(|r| r.split('"').next()) {
            out.insert(name.to_string(), v.to_string());
        }
    }
    out
}

/// "vol.Coerce(bool)" -> "bool"; "vol.All(cv.ensure_list, [cv.string])" -> "array".
fn kind_of(rhs: &str) -> &'static str {
    let flat: String = rhs.split_whitespace().collect();
    if flat.contains("Coerce(bool)") || flat.contains("boolean") {
        return "bool";
    }
    if flat.contains("ensure_list") || flat.contains("cv.string") {
        return "array";
    }
    if flat.contains("Coerce(int)") || flat.contains("Coerce(float)") {
        return "number";
    }
    "string"
}

/// Keys of the domain block of a voluptuous CONFIG_SCHEMA.
/// Returns ("", keys) for the domain block itself and ("features", keys) for a nested block.
pub fn parse_schema(text: &str, consts: &BTreeMap<String, String>) -> BTreeMap<String, BTreeMap<String, (String, Option<String>)>> {
    let lines: Vec<&str> = text.lines().collect();
    let Some(start) = lines.iter().position(|l| {
        let t = l.trim_start();
        t.starts_with("DOMAIN:") && t.contains("vol.Schema(")
    }) else {
        return BTreeMap::new();
    };

    let mut out: BTreeMap<String, BTreeMap<String, (String, Option<String>)>> = BTreeMap::new();
    out.insert(String::new(), BTreeMap::new());
    let mut block = String::new();
    let mut block_indent: usize = 0;
    let mut desc: Option<String> = None;
    let mut skip_until = 0usize;

    for i in start + 1..lines.len() {
        if i < skip_until {
            continue;
        }
        // a marker and its value may wrap over several lines:
        //   vol.Optional(\n  NAME, default=False\n): vol.Coerce(\n  bool\n),
        // join them into one statement before parsing
        let mut joined_lines = lines[i].trim().to_string();
        let mut end = i;
        let starts_marker = joined_lines.starts_with("vol.Optional(") || joined_lines.starts_with("vol.Required(");
        if starts_marker {
            // first the marker itself (it may wrap before the closing bracket)
            while !joined_lines.contains("):") && end + 1 < lines.len() {
                end += 1;
                let nxt = lines[end].trim();
                if nxt.starts_with('#') {
                    break;
                }
                joined_lines.push(' ');
                joined_lines.push_str(nxt);
            }
            // then its value if it wraps over the following lines (a nested vol.Schema block is
            // not a wrapped value: its body is parsed on the following lines)
            loop {
                let Some((_, rhs_part)) = joined_lines.split_once("):") else { break };
                if rhs_part.contains("vol.Schema(") {
                    break;
                }
                let open = rhs_part.matches('(').count();
                let close = rhs_part.matches(')').count();
                if open <= close || end + 1 >= lines.len() {
                    break;
                }
                end += 1;
                let nxt = lines[end].trim();
                if nxt.starts_with('#') {
                    break;
                }
                joined_lines.push(' ');
                joined_lines.push_str(nxt);
            }
            skip_until = end + 1;
        }
        let s = joined_lines.as_str();
        let raw = lines[i];
        let indent = raw.len() - raw.trim_start().len();

        if s.is_empty() {
            continue;
        }
        if let Some(rest) = s.strip_prefix('#') {
            let t = rest.trim();
            if !t.is_empty() {
                desc = Some(t.to_string());
            }
            continue;
        }
        if s.starts_with(')') {
            if !block.is_empty() && indent <= block_indent {
                block.clear();
            }
            continue;
        }
        let Some((marker, after)) = s.split_once('(') else { continue };
        if !(marker.starts_with("vol.Optional") || marker.starts_with("vol.Required")) {
            continue;
        }
        // the field name is the first argument: NAME, or a literal
        let Some(arg) = after.split([')', ',']).next() else { continue };
        let arg = arg.trim();
        if arg.is_empty() || arg.contains('(') || arg.contains('"') {
            continue;
        }
        let name = consts.get(arg).cloned().unwrap_or_else(|| arg.to_ascii_lowercase());
        let Some((_, rhs)) = s.split_once("):") else { continue };
        let rhs = rhs.trim();

        // close a nested block when the indentation comes back out
        if !block.is_empty() && indent <= block_indent {
            block.clear();
        }

        if rhs.contains("vol.Schema(") && !rhs.trim_end().ends_with("),") {
            block = name;
            block_indent = indent;
            out.entry(block.clone()).or_default();
            desc = None;
            continue;
        }

        // the value may wrap over the next lines: vol.Coerce(\n bool\n)
        let mut joined = rhs.to_string();
        if rhs.matches('(').count() > rhs.matches(')').count() {
            for j in i + 1..(i + 4).min(lines.len()) {
                let t = lines[j].trim();
                if t.starts_with("vol.Optional") || t.starts_with("vol.Required") {
                    break;
                }
                joined.push(' ');
                joined.push_str(t);
                if joined.matches('(').count() <= joined.matches(')').count() {
                    break;
                }
            }
        }
        let entry = (kind_of(&joined).to_string(), desc.take().map(|d| d.chars().take(140).collect()));
        out.entry(block.clone()).or_default().insert(name, entry);
    }
    out
}

fn dir_names(dir: &Path) -> Vec<String> {
    let mut names = Vec::new();
    let Ok(rd) = fs::read_dir(dir) else { return names };
    for e in rd.flatten() {
        if e.path().is_dir() {
            if let Some(n) = e.file_name().to_str() {
                names.push(n.to_string());
            }
        }
    }
    names.sort();
    names
}

/// Does the parsed CONFIG_SCHEMA allow keys it does not list? voluptuous rejects them unless
/// the schema says `extra=vol.ALLOW_EXTRA`; a schema that says so (or is built with
/// cv.schema_with_slug_keys / vol.Any) cannot be used to call an unknown key a typo.
fn allows_extra(text: &str) -> bool {
    let flat: String = text.split_whitespace().collect();
    flat.contains("ALLOW_EXTRA") || flat.contains("schema_with_slug_keys")
}

/// All custom integrations found under `<root>/custom_components`, one table per domain.
pub fn custom_components(root: &Path) -> Value {
    let base = root.join("custom_components");
    let mut tables = Vec::new();
    for dom in dir_names(&base) {
        let d = base.join(&dom);
        let const_py = d.join("config").join("const.py");
        let mut schema_py = d.join("config").join("schema.py");
        if !schema_py.is_file() {
            schema_py = d.join("__init__.py");
        }
        let Ok(schema_text) = fs::read_to_string(&schema_py) else { continue };
        let consts = fs::read_to_string(&const_py).map(|t| consts(&t)).unwrap_or_default();
        let parsed = parse_schema(&schema_text, &consts);
        let Some(domain_keys) = parsed.get("") else { continue };
        if domain_keys.is_empty() {
            continue;
        }

        let mut root_keys: Vec<String> = domain_keys.keys().cloned().collect();
        let mut tree = Map::new();
        let mut kinds = Map::new();
        let mut descs = Map::new();
        for (path, keys) in &parsed {
            if !path.is_empty() {
                tree.insert(path.clone(), json!(keys.keys().cloned().collect::<Vec<_>>()));
                if !root_keys.contains(path) {
                    root_keys.push(path.clone());
                }
            }
            for (k, (kind, desc)) in keys {
                kinds.entry(k.clone()).or_insert_with(|| json!(kind));
                if let Some(d) = desc {
                    descs.entry(k.clone()).or_insert_with(|| json!(d));
                }
            }
        }
        root_keys.sort();
        let strict = !allows_extra(&schema_text);
        let closed: Vec<String> = if strict {
            let mut c: Vec<String> = parsed.keys().cloned().collect();
            c.sort();
            c
        } else {
            Vec::new()
        };
        tables.push(json!({
            "name": dom,
            "rootKey": dom,
            "match": "^$",            // matched by the top-level key of the file, not by path
            "root": root_keys,
            "tree": tree,
            // blocks whose key list is exhaustive (the schema rejects unknown keys there)
            "closed": closed,
            "kinds": kinds,
            "descs": descs,
        }));
    }
    Value::Array(tables)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCHEMA: &str = r#"
CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                # Required client ID as registered with the OIDC provider
                vol.Required(CLIENT_ID): vol.Coerce(str),
                # Which OIDC well-known URL should we use?
                vol.Required(DISCOVERY_URL): vol.Coerce(str),
                # Additional scopes
                vol.Optional(ADDITIONAL_SCOPES, default=[]): vol.All(
                    cv.ensure_list, [cv.string]
                ),
                vol.Optional(FEATURES): vol.Schema(
                    {
                        # Automatically links users
                        vol.Optional(FEATURES_AUTOMATIC_USER_LINKING): vol.Coerce(bool),
                        vol.Optional(
                            FEATURES_FORCE_HTTPS, default=False
                        ): vol.Coerce(
                            bool
                        ),
                    }
                ),
                vol.Optional(NETWORK): vol.Schema(
                    {
                        vol.Optional(NETWORK_TLS_VERIFY, default=True): vol.Coerce(bool),
                    }
                ),
            }
        )
    },
    extra=vol.REMOVE_EXTRA,
)
"#;

    #[test]
    fn parses_domain_keys_nested_blocks_and_kinds() {
        let mut c = BTreeMap::new();
        c.insert("CLIENT_ID".into(), "client_id".into());
        c.insert("DISCOVERY_URL".into(), "discovery_url".into());
        c.insert("ADDITIONAL_SCOPES".into(), "additional_scopes".into());
        c.insert("FEATURES".into(), "features".into());
        c.insert("FEATURES_AUTOMATIC_USER_LINKING".into(), "automatic_user_linking".into());
        c.insert("FEATURES_FORCE_HTTPS".into(), "force_https".into());
        c.insert("NETWORK".into(), "network".into());
        c.insert("NETWORK_TLS_VERIFY".into(), "tls_verify".into());
        let parsed = parse_schema(SCHEMA, &c);
        let root = parsed.get("").unwrap();
        assert!(root.contains_key("client_id"));
        assert!(root.contains_key("discovery_url"));
        assert_eq!(root["additional_scopes"].0, "array");
        assert!(root["client_id"].1.as_deref().unwrap().contains("client ID"));
        let features = parsed.get("features").unwrap();
        assert_eq!(features["automatic_user_linking"].0, "bool");
        assert_eq!(features["force_https"].0, "bool");
        let network = parsed.get("network").unwrap();
        assert_eq!(network["tls_verify"].0, "bool");
    }

    #[test]
    fn const_map_reads_string_constants() {
        let c = consts("DOMAIN = \"auth_oidc\"\nCLIENT_ID = \"client_id\"\n# comment\nN = 5\n");
        assert_eq!(c.get("CLIENT_ID").unwrap(), "client_id");
        assert_eq!(c.get("DOMAIN").unwrap(), "auth_oidc");
        assert!(!c.contains_key("N"));
    }

    #[test]
    fn allow_extra_marks_the_schema_as_open() {
        assert!(!allows_extra("CONFIG_SCHEMA = vol.Schema({DOMAIN: vol.Schema({})})"));
        assert!(allows_extra("CONFIG_SCHEMA = vol.Schema({DOMAIN: vol.Schema({})}, extra=vol.ALLOW_EXTRA)"));
        assert!(allows_extra("CONFIG_SCHEMA = vol.Schema({DOMAIN: cv.schema_with_slug_keys(vol.Any(X, None))})"));
    }

    #[test]
    fn missing_schema_gives_nothing() {
        assert!(parse_schema("CONFIG_SCHEMA = vol.Schema({})\n", &BTreeMap::new()).is_empty());
    }
}
