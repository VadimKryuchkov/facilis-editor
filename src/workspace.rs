//! Per-user editor workspace kept on the server: which tabs are open, which one is active,
//! and where the caret was in every file. One JSON file in the data folder, keyed by the
//! Home Assistant user id the Supervisor puts in `X-Remote-User-Id` (fallback `local`).
//!
//! Writes are deltas: `set_place` merges a single path, `set_tabs` replaces the open set.
//! Two tabs on different files therefore never wipe each other's places.

use std::path::PathBuf;

use serde_json::{json, Map, Value};

/// Places kept per user; the least recently written entries are dropped first.
const PLACES_CAP: usize = 200;
/// The open tab set and a path are capped too: the whole file is read and written on every
/// workspace call, so one huge request must not be able to bloat it for everybody.
const TABS_CAP: usize = 100;
const PATH_MAX: usize = 512;

pub struct Store {
    pub path: PathBuf,
}

fn empty_user() -> Value {
    json!({ "tabs": [], "active": "", "places": {} })
}

/// The whole file; a corrupt file is treated as empty rather than blocking the editor.
fn read_all(path: &PathBuf) -> Map<String, Value> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

fn write_all(path: &PathBuf, all: &Map<String, Value>) -> Result<(), String> {
    let text = serde_json::to_string(all).map_err(|e| e.to_string())?;
    // tmp + rename like fs::write: a torn write here would lose every user's workspace
    let tmp = path.with_extension(format!("json.tmp-{}", std::process::id()));
    std::fs::write(&tmp, &text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

fn user_mut<'a>(all: &'a mut Map<String, Value>, user: &str) -> &'a mut Map<String, Value> {
    let entry = all.entry(user.to_string()).or_insert_with(empty_user);
    if !entry.is_object() {
        *entry = empty_user();
    }
    entry.as_object_mut().expect("object")
}

impl Store {
    pub fn new(path: PathBuf) -> Self {
        Store { path }
    }

    /// This user's record, `{tabs, active, places}`; defaults when there is none yet.
    pub fn get(&self, user: &str) -> Value {
        read_all(&self.path).get(user).cloned().unwrap_or_else(empty_user)
    }

    /// Replace the open set: `{tabs: [{path, line, col, scroll}], active}`.
    pub fn set_tabs(&self, user: &str, body: &Value) -> Result<Value, String> {
        let tabs = match body.get("tabs") {
            Some(v) if v.is_array() => v.as_array().cloned().unwrap_or_default(),
            _ => Vec::new(),
        };
        if tabs.len() > TABS_CAP {
            return Err(format!("bad_request: at most {TABS_CAP} tabs"));
        }
        if tabs.iter().any(|t| {
            t.get("path").and_then(|v| v.as_str()).map(|p| p.len() > PATH_MAX).unwrap_or(false)
        }) {
            return Err("bad_request: tab path is too long".to_string());
        }
        let active = match body.get("active") {
            Some(v) if v.is_string() => v.clone(),
            _ => json!(""),
        };
        if active.as_str().map(|a| a.len() > PATH_MAX).unwrap_or(false) {
            return Err("bad_request: active path is too long".to_string());
        }
        let mut all = read_all(&self.path);
        let out;
        {
            let e = user_mut(&mut all, user);
            e["tabs"] = Value::Array(tabs);
            e["active"] = match body.get("active") {
                Some(v) if v.is_string() => v.clone(),
                _ => json!(""),
            };
            out = Value::Object(e.clone());
        }
        write_all(&self.path, &all)?;
        Ok(out)
    }

    /// Merge one file's place: `{path, line, col, scroll}` → stored under `places[path]`
    /// with a timestamp used only to evict the oldest entries over the cap.
    pub fn set_place(&self, user: &str, body: &Value) -> Result<Value, String> {
        let path = body.get("path").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if path.is_empty() {
            return Err("bad_request".to_string());
        }
        if path.len() > PATH_MAX {
            return Err("bad_request: path is too long".to_string());
        }
        let at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let mut all = read_all(&self.path);
        let out;
        {
            let e = user_mut(&mut all, user);
            if !e.get("places").map(|v| v.is_object()).unwrap_or(false) {
                e["places"] = json!({});
            }
            let places = e["places"].as_object_mut().expect("object");
            let mut entry = json!({
                "line": body.get("line").and_then(|v| v.as_u64()).unwrap_or(0),
                "col": body.get("col").and_then(|v| v.as_u64()).unwrap_or(0),
                "scroll": body.get("scroll").and_then(|v| v.as_u64()).unwrap_or(0),
            });
            entry["at"] = json!(at);
            places.insert(path, entry);
            while places.len() > PLACES_CAP {
                let oldest = places
                    .iter()
                    .min_by_key(|(_, v)| v.get("at").and_then(|x| x.as_u64()).unwrap_or(0))
                    .map(|(k, _)| k.clone());
                match oldest {
                    Some(k) => { places.remove(&k); }
                    None => break,
                }
            }
            out = Value::Object(e.clone());
        }
        write_all(&self.path, &all)?;
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (tempfile::TempDir, Store) {
        let d = tempfile::tempdir().unwrap();
        let s = Store::new(d.path().join("workspace.json"));
        (d, s)
    }

    #[test]
    fn empty_until_written() {
        let (_d, s) = store();
        let v = s.get("user-1");
        assert_eq!(v["tabs"], json!([]));
        assert_eq!(v["places"], json!({}));
    }

    #[test]
    fn tabs_are_replaced_and_users_are_separate() {
        let (_d, s) = store();
        s.set_tabs("u1", &json!({"tabs":[{"path":"a.yaml","line":3,"col":2,"scroll":40}],"active":"a.yaml"})).unwrap();
        s.set_tabs("u2", &json!({"tabs":[],"active":""})).unwrap();
        let v = s.get("u1");
        assert_eq!(v["tabs"][0]["path"], "a.yaml");
        assert_eq!(v["active"], "a.yaml");
        assert_eq!(s.get("u2")["tabs"], json!([]));
        // a second write replaces the whole set, nothing accumulates
        s.set_tabs("u1", &json!({"tabs":[{"path":"b.yaml"}],"active":"b.yaml"})).unwrap();
        assert_eq!(s.get("u1")["tabs"].as_array().unwrap().len(), 1);
        assert_eq!(s.get("u1")["tabs"][0]["path"], "b.yaml");
    }

    #[test]
    fn place_is_a_delta_per_path() {
        let (_d, s) = store();
        s.set_place("u1", &json!({"path":"packages/a.yaml","line":10,"col":2,"scroll":100})).unwrap();
        s.set_place("u1", &json!({"path":"configuration.yaml","line":4,"col":0,"scroll":0})).unwrap();
        let v = s.get("u1");
        assert_eq!(v["places"]["packages/a.yaml"]["line"], 10);
        assert_eq!(v["places"]["configuration.yaml"]["line"], 4, "the other path survives");
        // writing the same path again overwrites just that entry
        s.set_place("u1", &json!({"path":"packages/a.yaml","line":11,"col":0,"scroll":0})).unwrap();
        assert_eq!(s.get("u1")["places"]["packages/a.yaml"]["line"], 11);
        assert_eq!(s.get("u1")["places"]["configuration.yaml"]["line"], 4);
        // a path is required
        assert!(s.set_place("u1", &json!({"line":1})).is_err());
    }

    #[test]
    fn places_are_capped_by_oldest_write() {
        let (_d, s) = store();
        for i in 0..(PLACES_CAP + 5) {
            s.set_place("u1", &json!({"path": format!("f{i}.yaml"), "line": 1})).unwrap();
        }
        let v = s.get("u1");
        let places = v["places"].as_object().unwrap();
        assert_eq!(places.len(), PLACES_CAP);
        assert!(!places.contains_key("f0.yaml"), "the oldest entry is gone");
        assert!(places.contains_key(&format!("f{}.yaml", PLACES_CAP + 4)));
    }

    #[test]
    fn tabs_and_paths_are_capped() {
        let (_d, s) = store();
        let many: Vec<Value> = (0..=TABS_CAP).map(|i| json!({"path": format!("f{i}.yaml")})).collect();
        let e = s.set_tabs("u1", &json!({"tabs": many, "active": "f0.yaml"})).unwrap_err();
        assert!(e.starts_with("bad_request"), "{e}");
        // the cap itself is accepted, the one over it is not written at all
        let at_cap: Vec<Value> = (0..TABS_CAP).map(|i| json!({"path": format!("f{i}.yaml")})).collect();
        s.set_tabs("u1", &json!({"tabs": at_cap, "active": "f0.yaml"})).unwrap();
        assert_eq!(s.get("u1")["tabs"].as_array().unwrap().len(), TABS_CAP);
        // a path over the limit is refused, both in tabs and in place
        let long = "x".repeat(PATH_MAX + 1);
        assert!(s.set_tabs("u1", &json!({"tabs":[{"path": long}], "active": ""})).is_err());
        assert!(s.set_tabs("u1", &json!({"tabs":[], "active": long})).is_err());
        assert!(s.set_place("u1", &json!({"path": long, "line": 1})).is_err());
        // the file on disk did not grow from the refused requests
        let raw = std::fs::read_to_string(&s.path).unwrap();
        assert!(!raw.contains("xxxxxxx"), "refused paths are not stored");
    }

    #[test]
    fn corrupt_file_falls_back_to_defaults() {
        let (d, s) = store();
        std::fs::write(d.path().join("workspace.json"), "{not json").unwrap();
        assert_eq!(s.get("u1")["tabs"], json!([]));
        s.set_tabs("u1", &json!({"tabs":[{"path":"a.yaml"}],"active":"a.yaml"})).unwrap();
        assert_eq!(s.get("u1")["tabs"][0]["path"], "a.yaml");
    }
}
