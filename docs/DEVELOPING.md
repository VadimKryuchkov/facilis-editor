# How Facilis Editor is built

Notes for developers and for anyone reviewing the app: what lives where, what the server
exposes, and where every piece of data a hint or a hover tip shows comes from. User-facing
documentation is in [facilis/DOCS.md](../facilis/DOCS.md).

## Shape of the app

One static binary (Rust, musl, amd64 and aarch64) serves both the HTTP API and the front end.
The front end is plain HTML, CSS and JavaScript — no framework, no build step — embedded into
the binary by `rust-embed` (`src/main.rs`, `#[folder = "web/"]`). An edit under `web/` needs a
rebuild to show up; the browser executes the scripts as they are.

| Path | What it is |
|---|---|
| `src/main.rs` | Router, handlers, static assets, ingress guard, `AppState` |
| `src/fs.rs` | All file access: `list`, `read`, `write` (atomic), `mkdir`, `rename`, `delete`, `stat`, `secret_keys`, path normalisation and exclusions |
| `src/syntax.rs` | YAML/JSON syntax check, error classification into a closed set of codes |
| `src/git.rs` | The history repo under `/data/config.git`: commit on save, `history`, `diff`, `restore` |
| `src/ha.rs` | Home Assistant API: `check_config`, `apply` (reload/restart), `states`, `lists` (WebSocket) |
| `src/schema.rs` | Custom integration schemas read from `custom_components/*` |
| `src/workspace.rs` | Per-user workspace file (`/data/workspace.json`): tabs, caret, scroll; written atomically (tmp + rename) under its own mutex |
| `src/log.rs` | The `log_level` option: a tiny stderr logger that drops lines below the configured threshold |
| `web/app.js` | The whole front end |
| `web/ac-yaml.js` | YAML autocompletion module (`window.AC_MODULES.yaml`) |
| `web/ha-schema.js`, `web/app-schemas.js` | Generated dictionaries — never edited by hand |
| `web/i18n.js` | Translation engine: `LANGS`, `matchLang`, `t()`, and the loader that pulls in `i18n.<lang>.js` for the one language in use |
| `web/i18n.<lang>.js` | One file per language (23): `window.I18N_STR[<lang>] = {...}`; a new language is a new file plus an entry in `LANGS`, every key must exist in every locale (`front_test` enforces it) |
| `tools/` | Generators and tests: `ha_schema.py`, `app_schemas.py`, `front_test.js`, `build.sh` |
| `docs/PLAN-smart-hints.md` | The working plan: phases, decisions taken, verified limitations |
| `docs/SCHEMA.md` | How the dictionaries and the icon data are made: the generators, the runtime readers, what to rerun and what the limits are |

## Request path and trust boundary

Every request goes through `guard!` → `allowed()`: only the Supervisor proxy
(`172.30.32.2`), loopback, or a oneshot call with no address (tests) gets in. The app is
ingress-only by design. The workspace user comes from the `X-Remote-User-Id` header the
Supervisor adds, falling back to `local` (direct calls and tests).

File access is confined to the configuration folder by `fs::resolve`: no `..`, no absolute
paths, no backslashes, no symlinks (a symlink could point into `.storage`), and an exclusion
list for dot files, databases, logs, archives, `__pycache__`, `deps`, `tts`, `image`,
`www/community`. Reading and writing only touch text extensions (`fs::TEXT_EXT`). Writes are
atomic (temp file + rename) and keep the original mode, so `secrets.yaml` stays `600`.

The Home Assistant token (`SUPERVISOR_TOKEN`) never leaves the server: the browser talks to
`/api/*` only, and the server calls Home Assistant with the token. **No secret value is ever
returned by any endpoint** — the hover tip asks for key *names* only (`fs::secret_keys`).

## HTTP API

All routes are relative to the ingress prefix.

| Route | What it does |
|---|---|
| `GET /health` | `ok` |
| `GET /api/tree?path=` | One folder: `[{name, is_dir}]` |
| `GET /api/file?path=` | `{path, text}` |
| `POST /api/file` | `{path, text, expect?}` — save; `expect` is the text the tab was opened with, a mismatch is `409 conflict`; the commit carries the text sent, not the disk state |
| `POST /api/syntax` | `{path, text}` → `{errors: [{line, column, code, message}]}` |
| `POST /api/mkdir`, `/api/rename`, `/api/delete` | File management |
| `GET /api/history?path=`, `/api/diff`, `POST /api/restore` | Git history; `restore` takes `{path, hash, expect?}` and answers `409 conflict` on a stale `expect`, `404 not_found` for an unknown hash |
| `POST /api/check` | `check_config` → `{result, errors, warnings}` |
| `GET /api/states` | `{entities: [id], states: {id: {state, name?, unit?, changed?}}}` — live from Home Assistant, cached 30 s in the browser |
| `GET /api/lists` | `{services: [name], service_desc: {name: text}, triggers: [name], conditions: [name]}` — one WebSocket round trip (`get_services` + platform subscriptions) |
| `POST /api/stat` | `{paths: [rel], secrets: [rel]}` → `{paths: {rel: {exists, is_dir, size?, mtime?, children?}}, secretKeys: {rel: [key]}}` — path facts and secret key names, no values |
| `GET /api/custom-schemas` | Dictionaries of installed custom integrations |
| `POST /api/apply` | `{mode: "reload"|"restart"}` |
| `GET /api/workspace`, `POST /api/workspace/place`, `POST /api/workspace/tabs` | Per-user tabs, caret and scroll (the two writes are deltas, so two tabs cannot wipe each other) |

## Where the data behind hints comes from

Full procedure, per source, with the commands to rerun: [SCHEMA.md](SCHEMA.md).

- **Static dictionary** — `tools/ha_schema.py` runs by hand, never at runtime: it downloads
  the Home Assistant configuration JSON Schema and writes `web/ha-schema.js` (`root`,
  `automation`, `script`, `actions`, `triggers`, `conditions`, `triggerCommon`,
  `conditionCommon`, `triggerTypes`, `conditionTypes`, `enums`, `kinds`, `descs`, `tags`,
  `tree`). `tools/app_schemas.py` does the same for zigbee2mqtt (`web/app-schemas.js`).
  Regenerate after a schema change and commit the result; the output is deterministic.
- **`kinds`** — the value kind per key: `string`, `number`, `bool`, `enum`, `entity`,
  `const`, `array`, `object`. It decides which value list a key gets.
- **`tags`** — the YAML tags allowed in a key's value: the `!include_dir_*` forms come from the
  schema `pattern`s, `!include` and `!secret` are added for the scalar slots the schema
  accepts them in (the schema itself never mentions `!secret`). The suggestion list offers
  them only while the tag itself is being typed.
- **Custom integrations** — `src/schema.rs` reads `custom_components/*/config/schema.py` at
  runtime and hands the tables to the browser (`/api/custom-schemas`).
- **Live data** — entities and services from `/api/states` and `/api/lists`, cached for the
  session and re-read on window focus at most once per 30 s (`reloadLive` in `app.js`). There
  is no polling timer.
- **Hints are computed from the text around the caret** — the YAML document is not parsed as
  a whole; `web/ac-yaml.js` looks at the line and its ancestors (`ancestors`, `treeKeys`).

## Hover tips (phase 6c, 0.20.0)

`hoverInfo(tab, lineNo, col)` in `web/app.js` returns `{main, detail, span?, ref?}` or `null`;
`refHoverAt` underlines the span and draws the two lines in the existing `#tip` element.
Everything comes from data already in memory — **nothing is fetched on hover**. The tip
shows, in this order of precedence:

1. **A reference** — `!secret key`, `!include file`, `!include_dir_* folder`, `filename:`:
   the key is in the secrets file (or not), the file exists with its size and mtime (or not).
   The facts come from `POST /api/stat`, asked on file open and after a save (`refreshStat`),
   not on hover. Secret values never leave the server; the tip names the key and the file.
2. **A problem on the line** — a syntax error (`tab.errors`) or a dictionary warning
   (`tab.warn`) shows its message.
3. **An entity** — `S.states[id]` from `/api/states`: the state with its unit, then the
   friendly name and the last change. The server sends a compact one-line state (capped at 80
   chars), never the full attribute map.
4. **A service** — `S.serviceDesc[name]` from `/api/lists`: the description Home Assistant
   sends in `get_services`.
5. **A schema key** — `H.descs[key]` from the generated dictionary, the same text the
   suggestion list shows while typing.

Which hover shows a tip is a setting: **Settings → Hover tips** — `Hold Ctrl` (default, the
behaviour before 0.20.0) or `On hover` (`localStorage["facilis.hover"]`).

## Front-end state that outlives a tab

`localStorage`: `facilis.theme`, `facilis.indent`, `facilis.font`, `facilis.hints`,
`facilis.hover`, `facilis.keymap`, `facilis.keys`, `facilis.tree`, `facilis.open` (fallback
only). Open tabs, the active tab and the caret/scroll of every file live on the server per
Home Assistant user (`/data/workspace.json`), so the workspace follows the account from the
desktop to the phone.

## Tests

```bash
cargo test --locked          # Rust: fs, syntax, git, ha, workspace, handlers
node tools/front_test.js     # front end without a browser: pure functions + a fake DOM
```

`front_test.js` loads the real `web/` files into a `Function` and exercises the pure parts of
`app.js` (`hoverInfo`, `refToken`, `delLine`, `actionForKey`, …). New non-trivial logic in
`app.js` should come with a block there; a new i18n key must be added to all 23 locales
(`front_test` checks every key). CI also runs hadolint, yamllint and ShellCheck.

## Build and release

`tools/build.sh` builds both binaries into `facilis/rootfs/usr/bin/`. The Dockerfile in
`facilis/` picks the binary by `BUILD_ARCH`. Images are published to
`ghcr.io/vadimkryuchkov/facilis` by the **Build image** workflow on a published release only;
see [CONTRIBUTING.md](../CONTRIBUTING.md) for the release steps.
