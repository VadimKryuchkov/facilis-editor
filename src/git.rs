use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

use crate::fs::ApiError;

pub struct Git {
    pub dir: PathBuf,
    pub root: PathBuf,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Commit {
    pub hash: String,
    pub time: String,
    pub message: String,
}

impl Git {
    pub fn new(dir: impl Into<PathBuf>, root: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into(), root: root.into() }
    }

    fn cmd(&self, args: &[&str]) -> Result<String, ApiError> {
        let out = Command::new("git")
            .arg("--git-dir")
            .arg(&self.dir)
            .arg("--work-tree")
            .arg(&self.root)
            .args(args)
            .output()
            .map_err(|_| ApiError::new("git_unavailable"))?;
        if !out.status.success() {
            return Err(ApiError::with("git_failed", String::from_utf8_lossy(&out.stderr).trim().to_string()));
        }
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    }

    pub fn ensure_repo(&self) -> Result<(), ApiError> {
        if !self.dir.exists() {
            std::fs::create_dir_all(self.dir.parent().unwrap_or(&self.dir)).map_err(|_| ApiError::new("io"))?;
            let init = Command::new("git").args(["init", "--bare"]).arg(&self.dir).output().map_err(|_| ApiError::new("git_unavailable"))?;
            if !init.status.success() {
                return Err(ApiError::with("git_failed", String::from_utf8_lossy(&init.stderr).to_string()));
            }
            let exclude = self.dir.join("info/exclude");
            std::fs::create_dir_all(exclude.parent().unwrap()).map_err(|_| ApiError::new("io"))?;
            std::fs::write(&exclude, EXCLUDE).map_err(|_| ApiError::new("io"))?;
            self.cmd(&["config", "user.name", "Facilis"])?;
            self.cmd(&["config", "user.email", "facilis@local"])?;
            let work = self.root.canonicalize().map_err(|_| ApiError::new("io"))?;
            self.cmd(&["config", "core.worktree", work.to_str().ok_or_else(|| ApiError::new("io"))?])?;
            self.cmd(&["config", "core.bare", "false"])?;
            let _ = self.cmd(&["add", "-A"]);
            if self.has_changes()? {
                self.cmd(&["commit", "-m", "baseline"])?;
            }
        }
        Ok(())
    }

    pub fn has_changes(&self) -> Result<bool, ApiError> {
        let out = self.cmd(&["status", "--porcelain"])?;
        Ok(!out.trim().is_empty())
    }

    pub fn commit_all(&self, msg: &str) -> Result<bool, ApiError> {
        self.cmd(&["add", "-A"])?;
        if !self.has_changes()? {
            return Ok(false);
        }
        self.cmd(&["commit", "-m", msg])?;
        Ok(true)
    }

    pub fn history(&self, rel: &str, limit: usize) -> Result<Vec<Commit>, ApiError> {
        let out = self.cmd(&["log", &format!("-{limit}"), "--format=%H%x09%aI%x09%s", "--", rel])?;
        Ok(out
            .lines()
            .filter_map(|l| {
                let mut it = l.splitn(3, '\t');
                Some(Commit { hash: it.next()?.to_string(), time: it.next()?.to_string(), message: it.next()?.to_string() })
            })
            .collect())
    }

    pub fn diff(&self, rel: &str, hash: &str) -> Result<String, ApiError> {
        if !hash.chars().all(|c| c.is_ascii_hexdigit()) || hash.len() < 7 {
            return Err(ApiError::new("bad_request"));
        }
        self.cmd(&["diff", hash, "--", rel])
    }

    /// Содержимое файла на коммите hash (корень репозитория — work-tree, поэтому путь
    /// файла указывается как есть: `<hash>:packages/x.yaml`).
    pub fn show(&self, rel: &str, hash: &str) -> Result<String, ApiError> {
        if !hash.chars().all(|c| c.is_ascii_hexdigit()) || hash.len() < 7 {
            return Err(ApiError::new("bad_request"));
        }
        // Путь в индексе git — относительно work-tree (корня /homeassistant).
        let out = self.cmd(&["show", &format!("{hash}:{rel}")])?;
        Ok(out)
    }

    /// Байты файла в последнем коммите (для проверки restore).
    pub fn head_blob(&self, rel: &str) -> Result<String, ApiError> {
        self.cmd(&["show", &format!("HEAD:{rel}")])
    }
}

pub const EXCLUDE: &str = "/.storage/\n/.git/\n/.cache/\n*.db\n*.db-*\n*.log*\n__pycache__/\ndeps/\ntts/\nimage/\n*.tar\n/www/community/\n";

impl Git {
    pub fn root_path(&self) -> &Path {
        &self.root
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, tempfile::TempDir, Git) {
        let root = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        std::fs::write(root.path().join("configuration.yaml"), "a: 1\n").unwrap();
        std::fs::write(root.path().join("home-assistant_v2.db"), "big").unwrap();
        std::fs::create_dir_all(root.path().join(".storage")).unwrap();
        std::fs::write(root.path().join(".storage/core"), "{}").unwrap();
        let g = Git::new(data.path().join("config.git"), root.path());
        g.ensure_repo().unwrap();
        (root, data, g)
    }

    #[test]
    fn baseline_commits_and_excludes_db() {
        let (root, _d, g) = setup();
        let h = g.history("configuration.yaml", 10).unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].message, "baseline");
        // .db и .storage не в репо
        let out = g.cmd(&["ls-files"]).unwrap();
        assert!(!out.contains("home-assistant_v2.db"));
        assert!(!out.contains(".storage"));
        assert!(out.contains("configuration.yaml"));
        let _ = root;
    }

    #[test]
    fn commit_history_and_restore_bytes() {
        let (root, _d, g) = setup();
        let orig = std::fs::read_to_string(root.path().join("configuration.yaml")).unwrap();
        std::fs::write(root.path().join("configuration.yaml"), "a: 2\n").unwrap();
        assert!(g.commit_all("edit configuration.yaml").unwrap());
        assert!(!g.commit_all("no change").unwrap());
        let h = g.history("configuration.yaml", 10).unwrap();
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].message, "edit configuration.yaml");
        // diff против baseline
        let d = g.diff("configuration.yaml", &h[1].hash).unwrap();
        assert!(d.contains("-a: 1") && d.contains("+a: 2"), "{d}");
        // restore baseline
        let old = g.show("configuration.yaml", &h[1].hash).unwrap();
        assert_eq!(old, orig);
        std::fs::write(root.path().join("configuration.yaml"), &old).unwrap();
        assert!(g.commit_all("restore configuration.yaml").unwrap());
        assert_eq!(std::fs::read_to_string(root.path().join("configuration.yaml")).unwrap(), orig);
        assert_eq!(g.head_blob("configuration.yaml").unwrap(), orig);
    }

    #[test]
    fn show_nested_path_at_commit() {
        let (root, _d, g) = setup();
        std::fs::create_dir_all(root.path().join("packages")).unwrap();
        std::fs::write(root.path().join("packages/p.yaml"), "p: 1\n").unwrap();
        assert!(g.commit_all("add p").unwrap());
        let h = g.history("packages/p.yaml", 5).unwrap();
        assert!(!h.is_empty());
        let blob = g.show("packages/p.yaml", &h[0].hash).unwrap();
        assert_eq!(blob, "p: 1\n");
    }

    #[test]
    fn bad_hash_rejected() {
        let (_r, _d, g) = setup();
        assert_eq!(g.show("configuration.yaml", "zzz").unwrap_err().code, "bad_request");
        assert_eq!(g.diff("configuration.yaml", "abc; rm -rf /").unwrap_err().code, "bad_request");
    }

    #[test]
    fn ensure_repo_is_idempotent() {
        let (root, _d, g) = setup();
        g.ensure_repo().unwrap();
        assert_eq!(g.history("configuration.yaml", 10).unwrap().len(), 1);
        let _ = root;
    }
}
