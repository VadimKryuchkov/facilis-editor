# Contributing

Issues and pull requests are welcome.

Read [docs/DEVELOPING.md](docs/DEVELOPING.md) first: it maps the code, lists the HTTP API and
shows where the data behind hints and hover tips comes from. The working plan is
[docs/PLAN-smart-hints.md](docs/PLAN-smart-hints.md).

## Reporting a problem

Open an issue with the app version, the Home Assistant version and the app log
(Settings → Apps → Facilis Editor → Log) set to `log_level: debug`.

## Working on the code

```bash
cargo test --locked          # Rust tests
cargo clippy --locked --all-targets -- -D warnings   # lints, same as CI
node tools/front_test.js     # front-end tests
tools/build.sh               # both binaries into facilis/rootfs/usr/bin/
```

The CI workflow runs the same tests plus clippy, hadolint, yamllint and ShellCheck on the
app files; run them before opening a pull request:

```bash
yamllint -c .yamllint .
shellcheck -e SC1008 -s bash facilis/rootfs/etc/s6-overlay/s6-rc.d/*/run facilis/rootfs/etc/s6-overlay/s6-rc.d/facilis/finish tools/build.sh
```

The front end has no build step: `web/` is embedded into the binary by `src/main.rs`,
so an edit in `web/` needs a rebuild to show up.

Bump `version` in `facilis/config.yaml` and add an entry to `facilis/CHANGELOG.md`
when a change should reach users.

## Releasing

A release is a tag `vX.Y.Z` plus a published GitHub release — the **Build image**
workflow runs only on `release: published`, so commits without a release never
publish an image.

1. Bump `version` in `facilis/config.yaml` (same number as the tag).
2. Commit, then tag the commit and push the tag:
   ```bash
   git tag -a v0.12.7 -m "Facilis Editor 0.12.7"
   git push origin v0.12.7
   ```
3. Create a GitHub release for that tag with the changelog entry as the text.

Tag only when an image should go out — everyday work stays untagged.
