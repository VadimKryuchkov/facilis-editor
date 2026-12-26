use std::path::PathBuf;
use std::process::Command;

use serde::Serialize;

use crate::fs::ApiError;

#[derive(Clone)]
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

    /// info/exclude is written into an existing repository as well: older ones did not
    /// know about dot files, so .HA_VERSION/.cloud stayed in the index.
    fn sync_exclude(&self) -> Result<(), ApiError> {
        let exclude = self.dir.join("info/exclude");
        if std::fs::read_to_string(&exclude).map(|s| s == EXCLUDE).unwrap_or(false) {
            return Ok(());
        }
        if let Some(p) = exclude.parent() {
            std::fs::create_dir_all(p).map_err(|_| ApiError::new("io"))?;
        }
        std::fs::write(&exclude, EXCLUDE).map_err(|_| ApiError::new("io"))?;
        // tracked dot files are removed from the index (they stay on disk)
        let tracked = self.cmd(&["ls-files"])?;
        let dots: Vec<&str> = tracked
            .lines()
            .filter(|l| l.split('/').any(|seg| seg.starts_with('.') && seg != ".gitignore"))
            .collect();
        if !dots.is_empty() {
            let mut args: Vec<&str> = vec!["rm", "--cached", "-q", "--"];
            args.extend_from_slice(&dots);
            let _ = self.cmd(&args);
            let _ = self.cmd(&["commit", "-m", "exclude service dot-files"]);
        }
        Ok(())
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
        self.sync_exclude()?;
        Ok(())
    }

    pub fn has_changes(&self) -> Result<bool, ApiError> {
        let out = self.cmd(&["status", "--porcelain"])?;
        Ok(!out.trim().is_empty())
    }

    /// Commit only the given paths (relative, as in the tree). Before this it was `add -A` over
    /// the whole /config, so Home Assistant edits elsewhere ended up in our commit.
    pub fn commit_paths(&self, msg: &str, paths: &[&str]) -> Result<bool, ApiError> {
        if paths.is_empty() {
            return Ok(false);
        }
        let mut args: Vec<&str> = vec!["add", "-A", "--"];
        args.extend_from_slice(paths);
        self.cmd(&args)?;
        // did anything actually change in these paths
        let mut sargs: Vec<&str> = vec!["status", "--porcelain", "--"];
        sargs.extend_from_slice(paths);
        let st = self.cmd(&sargs)?;
        if st.trim().is_empty() {
            return Ok(false);
        }
        let mut cargs: Vec<&str> = vec!["commit", "-m", msg, "--"];
        cargs.extend_from_slice(paths);
        self.cmd(&cargs)?;
        Ok(true)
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

    /// Content of a file at commit `hash` (the repository root is the work tree, so the path is
    /// used as is: `<hash>:packages/x.yaml`).
    pub fn show(&self, rel: &str, hash: &str) -> Result<String, ApiError> {
        if !hash.chars().all(|c| c.is_ascii_hexdigit()) || hash.len() < 7 {
            return Err(ApiError::new("bad_request"));
        }
        // The path in the git index is relative to the work tree (the /homeassistant root).
        let out = self.cmd(&["show", &format!("{hash}:{rel}")])?;
        Ok(out)
    }
}

/// The same service files the tree hides (`fs::is_service_file`), in gitignore syntax.
/// No `*.log*`/`*.db-*` wildcards: they would drop ordinary Home Assistant packages such as
/// `foo.logic.yaml` and `my.db-notes.yaml` from the history.
pub const EXCLUDE: &str = "/.storage/\n/.git/\n/.cache/\n.*\n!.gitignore\n*.db\n*.db-shm\n*.db-wal\n*.db-journal\n*.log\n*.log.*\nhome-assistant.log*\n__pycache__/\ndeps/\ntts/\nimage/\n*.tar\n/www/community/\n";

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
        // .db and .storage stay out of the repository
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
        // diff against the baseline
        let d = g.diff("configuration.yaml", &h[1].hash).unwrap();
        assert!(d.contains("-a: 1") && d.contains("+a: 2"), "{d}");
        // restore baseline
        let old = g.show("configuration.yaml", &h[1].hash).unwrap();
        assert_eq!(old, orig);
        std::fs::write(root.path().join("configuration.yaml"), &old).unwrap();
        assert!(g.commit_all("restore configuration.yaml").unwrap());
        assert_eq!(std::fs::read_to_string(root.path().join("configuration.yaml")).unwrap(), orig);
        let h2 = g.history("configuration.yaml", 10).unwrap();
        assert_eq!(h2.len(), 3);
        assert_eq!(g.show("configuration.yaml", &h2[0].hash).unwrap(), orig);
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
    fn dot_files_excluded_from_repo() {
        let (root, _d, g) = setup();
        std::fs::write(root.path().join(".cloud"), "token: abc\n").unwrap();
        std::fs::write(root.path().join(".HA_VERSION"), "2026.12.4\n").unwrap();
        std::fs::write(root.path().join(".gitignore"), "x\n").unwrap();
        std::fs::write(root.path().join("x.yaml"), "a: 1\n").unwrap();
        assert!(g.commit_paths("edit x.yaml", &["x.yaml"]).unwrap());
        let out = g.cmd(&["ls-files"]).unwrap();
        assert!(!out.contains(".cloud"), "{out}");
        assert!(!out.contains(".HA_VERSION"), "{out}");
        assert!(out.contains("x.yaml"), "{out}");
        // .gitignore is not excluded (the /.* pattern does not touch it)
        assert!(!g.cmd(&["check-ignore", ".gitignore"]).unwrap_or_default().contains(".gitignore"));
    }

    #[test]
    fn commit_paths_does_not_capture_foreign_edits() {
        let (root, _d, g) = setup();
        std::fs::write(root.path().join("automations.yaml"), "a: 1\n").unwrap();
        std::fs::write(root.path().join("zz.yaml"), "z: 1\n").unwrap();
        assert!(g.commit_paths("edit zz.yaml", &["zz.yaml"]).unwrap());
        let shown = g.cmd(&["show", "--stat", "--format=", "HEAD"]).unwrap();
        assert!(shown.contains("zz.yaml"), "{shown}");
        assert!(!shown.contains("automations.yaml"), "{shown}");
        // a modified but uncommitted automations.yaml must not go into the commit
        let st = g.cmd(&["status", "--porcelain"]).unwrap();
        assert!(st.contains("automations.yaml"), "{st}");
    }

    #[test]
    fn sync_exclude_drops_dot_files_from_old_repo() {
        let (root, _d, g) = setup();
        // emulate an old repository: a dot file is in the index
        std::fs::write(root.path().join(".cloud"), "token: abc\n").unwrap();
        let old_exclude = "/.storage/\n/.git/\n/.cache/\n";
        std::fs::write(g.dir.join("info/exclude"), old_exclude).unwrap();
        let _ = g.cmd(&["add", "-A"]).unwrap();
        let _ = g.cmd(&["commit", "-m", "old add"]).unwrap();
        assert!(g.cmd(&["ls-files"]).unwrap().contains(".cloud"));
        g.ensure_repo().unwrap();
        assert!(!g.cmd(&["ls-files"]).unwrap().contains(".cloud"));
        assert!(root.path().join(".cloud").exists(), "file on disk is untouched");
    }

    #[test]
    fn exclude_keeps_dotted_package_names() {
        let (root, _d, g) = setup();
        std::fs::create_dir_all(root.path().join("packages")).unwrap();
        std::fs::write(root.path().join("packages/foo.logic.yaml"), "a: 1\n").unwrap();
        std::fs::write(root.path().join("packages/my.db-notes.yaml"), "b: 2\n").unwrap();
        std::fs::write(root.path().join("packages/x.log"), "l: 1\n").unwrap();
        std::fs::write(root.path().join("packages/y.db"), "d: 1\n").unwrap();
        assert!(g.commit_paths("edit packages", &["packages"]).unwrap());
        let tracked: Vec<String> = g
            .cmd(&["ls-files", "packages"])
            .unwrap()
            .lines()
            .map(|l| l.trim().to_string())
            .collect();
        assert!(tracked.iter().any(|l| l == "packages/foo.logic.yaml"), "{tracked:?}");
        assert!(tracked.iter().any(|l| l == "packages/my.db-notes.yaml"), "{tracked:?}");
        assert!(!tracked.iter().any(|l| l == "packages/x.log"), "{tracked:?}");
        assert!(!tracked.iter().any(|l| l == "packages/y.db"), "{tracked:?}");
    }

    #[test]
    fn ensure_repo_is_idempotent() {
        let (root, _d, g) = setup();
        g.ensure_repo().unwrap();
        assert_eq!(g.history("configuration.yaml", 10).unwrap().len(), 1);
        let _ = root;
    }
}
