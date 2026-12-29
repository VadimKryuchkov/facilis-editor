//! Minimal stderr logger filtered by the add-on's `log_level` option (`debug`, `info`,
//! `warning`, `error`). Nothing here uses a logging crate: the add-on has one job for it —
//! keep the Supervisor log quiet at `info` and let `debug` add the detail a bug report needs.

use std::sync::OnceLock;

static LEVEL: OnceLock<u8> = OnceLock::new();

fn lvl(name: &str) -> u8 {
    match name {
        "debug" => 0,
        "info" => 1,
        "warning" => 2,
        "error" => 3,
        _ => 1,
    }
}

/// Set the threshold once at startup (from `/data/options.json`).
pub fn init(name: &str) {
    let _ = LEVEL.set(lvl(name));
}

fn current() -> u8 {
    *LEVEL.get().unwrap_or(&1)
}

/// Write one line when `level` is at least as severe as the configured threshold.
pub fn log(level: &str, msg: &str) {
    if lvl(level) >= current() {
        eprintln!("[{level}] {msg}");
    }
}

pub fn debug(msg: &str) {
    log("debug", msg);
}

pub fn info(msg: &str) {
    log("info", msg);
}

pub fn warn(msg: &str) {
    log("warning", msg);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn levels_are_ordered_and_unknown_is_info() {
        assert!(lvl("debug") < lvl("info"));
        assert!(lvl("info") < lvl("warning"));
        assert!(lvl("warning") < lvl("error"));
        assert_eq!(lvl("nonsense"), lvl("info"));
    }
}
