# Smart hints — plan (branch `feature/smart-hints`)

Goal: in the editor, at the caret position, tell the user what may be written there —
only the elements allowed in that place, including list items (`- `), and the allowed
values when the caret sits in a value position. Values must respect the real Home
Assistant entities, but only where an entity is actually accepted (a boolean field must
not offer entities). Moving the caret (including a newline) is the trigger.

## Decisions taken

- **Branch**: `feature/smart-hints`, cut from `134ba97` (v0.13.3, the stable release).
- **Source of truth for the file structure**: our own schema generator, no dependency on
  the `vscode-home-assistant` mirror. The HA core Python schemas
  (`homeassistant/components/automation/config.py`, `helpers/script.py`,
  `helpers/config_validation.py`, `components/homeassistant/triggers/*`) are the reference
  to read when updating the dictionary.
- **Runtime data from HA (live, matches the installed version)**: WebSocket
  `trigger_platforms/subscribe`, `condition_platforms/subscribe`, `get_services`,
  `validate_config`; REST `/api/states`, `/api/template`, `/api/config/core/check_config`.
  Legacy triggers (`state`, `time`, `numeric_state`, `template`) are not in the WS lists and
  stay static.
- **Suggestions are an experimental setting**, off by default (`Settings → Suggestions
  (experimental)`, `localStorage.facilis.hints`). While off, nothing pops up.
- **Trigger**: caret placement (including after Enter) with a ~1 s delay (to be tuned,
  then moved into settings). Enter on a fresh line is still a newline.
- **No suggestions inside an unclosed quoted string** on the line.
- **A Vim key set is rejected** (27.12.2026): modal editing (normal/insert/visual, sequences
  like `dd`/`ciw`, motions, registers) is a separate editor subsystem, not another entry in
  `KEYMAPS`, and it does not help the add-on get adopted by the community. Not planned.
- **Editing commands never open the hints window** (27.12.2026): `delLine`, `dupLine`,
  `toggleComment`, `format` set `S.acNoAuto` before `onEdit()`, so the list closes instead of
  popping up; the next typed character behaves as before.

## Status (0.16.7, 27.12.2026)

| Phase | State | Shipped in |
|---|---|---|
| 1 Typed dictionary | done | 0.14.0–0.14.5 |
| 2 Deeper context, list items, caret move | done | 0.14.6–0.14.9 |
| 3 Descriptions | done | 0.16.x (descriptions in `descs`) |
| 4 HA validation → clickable errors | done | 0.16.4 (errors), 0.16.6 (warnings from `check_config`) |
| 5 Extras — 5a tags, 5b tag argument, 5c Ctrl+click, 5d `icon:` → `mdi:*` with preview, 5f Enter → `  - ` — all done | done | 0.18.4, 0.19.3, 0.23.0, 0.25.0, 0.27.0 |
| 6 Hotkeys — keymap profiles (VS Code default, IDEA, custom), go-to-line, next error, tab switch, shortcut list (Ctrl+Shift+P) · 6b editing commands · 6c object info in tooltips | done | 0.18.0, 0.19.0, 0.20.0, 0.21.x |
| 8 How our dictionaries are filled — a written procedure + discuss covering every HA schema | done | 0.27.2 (`docs/SCHEMA.md`, `tools/mdi_icons.js` owns the popular set) |
| 9 Find in files (replace?) — search across the whole config tree | not started | — |
| 10 Full descriptions for keys and entities — parse the HA docs, keep the files on GitHub, lazy-load | not started | — |
| 11 Hints for boolean keys — explain the flag at the value position, not just true/false | not started | — |
| 7 Caret and scroll memory — server-side per HA user (`/data/workspace.json`, `GET /api/workspace`, `POST /api/workspace/place`, `POST /api/workspace/tabs`) | done | 0.17.0 |

Fixes shipped after 0.20.0 (all in 0.21.x):

- **A click outside the suggestion list closes it** (0.20.1): `acCloseOnOutside` on a document
  `mousedown`; a click on an item still picks it.
- **Full card for a long tip** (0.21.0): Ctrl+click on an entity, a service or a schema key
  opens `showCard` — title, scrollable body, Close (Esc / click outside). `descsFull` in
  `web/ha-schema.js` keeps the uncut text of the 28 descriptions `descs` trims at 140 chars.
- **The tip no longer hangs after the text moves** (0.21.1): `onwheel` and Ctrl-release hide it.
- **Second line of a tip** (0.21.2, 0.21.5): `tip_card` — "Ctrl+click — show description" —
  on an entity, a service and a schema key; the name/key moved to the card title.
- **Stale front-end after an add-on update** (0.21.3, 0.21.4): static assets send
  `cache-control: no-cache`, and `index.html` loads every script as `app.js?v=<version>`.
  Also: HA had two Facilis add-ons installed (`local_facilis` and an old `90a5c2ae_facilis`
  from GitHub) — the sidebar panel pointed at the old one; the old one is stopped/removed.

Added beyond the original plan, in this branch:

- **Per-file dictionaries** (0.15.0): `zigbee2mqtt/configuration.yaml` from its own JSON Schema
  (`tools/app_schemas.py` → `web/app-schemas.js`), matched by path regex.
- **Custom integrations** (0.16.0): `src/schema.rs` parses voluptuous `CONFIG_SCHEMA` from the
  installed `custom_components/*` at runtime, served by `GET /api/custom-schemas`.
- **Live lists** (0.16.2, 0.16.3): services, trigger and condition platforms over the HA
  WebSocket (`GET /api/lists`, one connection per panel open; re-read on focus, throttled 30 s).
- **Unknown-key warnings** (0.16.7): only where the dictionary is closed — the table carries
  `closed` (paths whose key list is exhaustive) and `extra` (keys the app writes itself, e.g.
  z2m `version`); Home Assistant's own dictionary has no `closed` and never warns. Custom
  integrations get `closed` only when their schema rejects unknown keys (no `ALLOW_EXTRA`).

## Phases

1. **Typed dictionary** (foundation). `tools/ha_schema.py` emits a `kind` per key from the
   JSON schema: `enum` (list of values), `bool`, `entity`, `number`, `string`, `list`,
   `object`, `file`, `icon`, `template`. `ac-yaml.js` picks the candidate list by `kind`:
   enum → values, bool → `true`/`false`, entity → live entities, number → nothing.
   Removes entities from boolean/number fields.
2. **Deeper context**: nested blocks (`choose` → `sequence` → `action`), list items `- `,
   caret-delay trigger (1 s, configurable), caret move (not only Enter).
3. **Descriptions**: return the docs URL from the schema descriptions (stripped in 0.13.0)
   and show it as a link in the popup. Descriptions are English-only: HA ships no
   localized descriptions for YAML schema keys.
4. **HA validation**: `POST /api/config/core/check_config` → parse `file, line N` → open
   the file and jump to the line; later WS `validate_config` for the block at the caret
   (`path`, `code: extra_keys_not_allowed`).
5. **Extras** (split into stages, each shippable on its own):
   - **5a — done (0.19.3).** `tags` map in `web/ha-schema.js` (from the schema patterns plus
     `!include`/`!secret` for the scalar slots); `ac-yaml.js` offers them only while a tag is
     being typed (`!` in the value), `entityWord` keeps `!` in the word, `acAccept` adds the
     space after a tag. Original note: Offer `!include`,
     `!include_dir_list`, `!include_dir_named`, `!include_dir_merge_list`,
     `!include_dir_merge_named` and `!secret` as value candidates only at the positions that
     accept a file/secret — not everywhere a string is expected. Fact from the schema: the
     `!include_dir_*` tags are already listed as `pattern` alternatives (312/570 occurrences),
     `!include ` and `!secret ` occur **0** times, so their allowed positions must come from
     our own list of value kinds (`file`/`string` slots: `!include`, and scalar values:
     `!secret`). Needs a `kind` marker in the dictionary so the front end knows.
   - **5b — done (0.23.0).** `pickupRows(dir, exts, expanded)` in `web/app.js` is the reusable
     folder picker (rows `{text, path, isDir, depth, open}`, extensions are a parameter,
     `null` = folders only); `pickRows` in `app.js` and the tag-argument branch of
     `web/ac-yaml.js` drive it: the base is the folder of the file being edited (checked in
     Home Assistant: `_include_yaml` joins `dirname(loader.get_name)`), `!include` shows
     folders + `.yaml`/`.yml`, `!include_dir_*` folders only, `!secret` the key names from
     `/api/stat`. Enter on a folder opens it in place (also on click), a file/secret key is
     inserted as a path relative to the file's folder, and the whole argument is replaced.
     No backend change: `/api/tree` already lists the folder and the result is cached in
     `S.dirCache`. Original note: After the tag, complete the argument by
     reading the config folder on the server: `!include <file>` → files and subdirectories
     from the tree (`GET /api/tree`), `!include_dir_named` / `!include_dir_merge_named` /
     `!include_dir_list` / `!include_dir_merge_list` → directories; `!secret <key>` → keys
     from `secrets.yaml` (parsed on the server, values never sent). Online read, no static
     copy of the user's files.
   - **5c Ctrl+click to the source.** **Done (0.18.4)**: `refToken(line, col)` recognises
     `!secret key`, `!include file`, `!include_dir_* folder`, `filename: path`; `ctrlClickRef`
     on the editor's click resolves the path next to the current file first, then from
     `/config` (`config/` prefix stripped), and opens it — `secrets.yaml` at the key line,
     `!include` as a tab, `!include_dir_*` expands the folder in the tree. Plain click still
     only places the caret. Hovering with Ctrl held (0.18.6) underlines the reference and
     shows a hand cursor (`refHoverAt`); the gesture is listed in the shortcut lists (0.18.5).
     On `!secret foo` open `secrets.yaml` at `foo:`; on
     `!include packages/x.yaml` open that file (and `!include_dir_*` opens the folder);
     on `filename:` values (media, tts, notify) open that file when it exists. Ctrl+click
     only — a plain click still places the caret, so nothing gets in the way. Same mechanism
     can later power go-to-definition for anchors.
   - **5d — done (0.27.0).** `icon:` (a schema position where an `mdi:*` name is accepted)
     opens the `mdi:` completion from `web/mdi-icons.js` (7 447 names, one space-joined
     string, 120 KB) loaded lazily on the first `icon:`; the preview of the icon is an `<svg>`
     in the row: paths of 232 popular icons are built in (`web/mdi-popular.js`, 70 KB, from
     `@mdi/js` 7.4.47), the rest are read from Home Assistant's own `static/mdi/<hash>.json`
     (index `static/mdi/iconMetadata.json`) on demand and cached per name — an unreachable
     static only means no preview, the names still work. `tools/mdi_icons.js` regenerates
     both files. The whole `mdi:name` token is replaced on accept (the word regexp now
     includes `:`, which also fixed `mdi:` being replaced partially).
   - **5f — done (0.25.0).** `lists` in `web/ha-schema.js` (generated by `tools/ha_schema.py`:
     `extra_module_url`, `extra_js_url_es5`, `trusted_proxies`, `trusted_networks`,
     `allowlist_external_dirs/urls`, `cors_allowed_origins`, `extra_html_url(_es5)` plus every
     `kind == array` key) and `isListKey` on the YAML module; Enter on `key:` with an empty
     value inserts `\n<indent>  - ` and the caret lands after the dash where the value hints
     appear. Enter on an existing scalar item (`- /local/a.js`) continues the list at the
     same indent; a mapping item (`- trigger: state`) keeps the deeper newline for its keys.
     Original note: Keys whose value is a list
     (`extra_module_url` under `frontend:` first; same shape: `trusted_proxies`,
     `allowlist_external_dirs`, ...) get their item hints instead of a blind newline: Enter on
     an empty value of such a key inserts `- ` at the right indent (`  - `) and the caret lands
     after it, where the normal value hints already appear for that key. Enter on a
     non-empty existing `- ` item continues the list the same way (already auto-indented
     today). Fact: `extra_module_url` is **not** in the HA JSON schema we generate from
     (0 occurrences, `frontend` is absent from it entirely) — this key's list and its item
     kind must be added by hand in `tools/ha_schema.py` (`frontend.extra_module_url`), and
     the list-item value hints come from the item's `kind` (string path → `/local/...` files
     from the tree, or plain strings). Not a YAML tag: pure completion + Enter behaviour.
   - **5e Remaining extras**: template editor with live preview (`POST /api/template` works:
     `{{ 1 + 2 }}` → `3`), folder picker over `/api/tree`, image preview.
6. **Hotkeys**: a shortcuts list, the core set already in the editor (Ctrl+S save, Ctrl+F
   find, Alt+W close tab, Ctrl+Z/Y undo/redo, Ctrl+Space hints) plus what was missing:
   go-to-line, next/previous tab, jump to the config check error.
   **Done (0.18.0)** with three key sets — VS Code (default), IntelliJ IDEA, custom (starts as
   a copy of the default list, one combination per action). The list opens on `Ctrl+Shift+P`
   or the `?` toolbar button. `Ctrl+N` is not offered: the browser keeps it (new window) and
   `preventDefault` does not work on it.
   **6b — done (0.19.0)**: editing commands with keys — `delLine` (`Ctrl+Shift+K` / IDEA `Ctrl+Y`),
   `dupLine` (`Alt+Shift+↓`), `toggleComment` (`Ctrl+/`, YAML and Python only), `format`
   (`Alt+Shift+F` / IDEA `Ctrl+Alt+L`; JSON re-indented, YAML trims trailing blanks). All four
   push an undo snapshot first. **Find in files is not a 6b command**: it is phase 9, and its
   key binding waits there too.
   **6c — object info in the tooltip** (added 27.12.2026). The editor already has a tooltip
   element (`#tip`, 0.18.9) that follows the pointer while Ctrl is held over a Ctrl+click
   reference. Widen it into the place that answers "what is this thing?" for the object under
   the pointer, without a click:
   - **entity_id** (`light.kitchen`, `sensor.laptop_cpu_temp` in any value position): the
     current state, friendly name, unit and last change, from the live HA states. Today
     `/api/states` returns only the entity ids (`ha::states` maps `entity_id`); it must also
     hand back the compact state object — a second endpoint (`GET /api/states?full=1`) or an
     extra map in the same answer, cached with the same 30 s age as the entity list.
   - **service** (`light.turn_on`): what the service does — the description HA sends in
     `get_services` (already loaded into `S.services`, the descriptions are dropped today).
   - **schema key** (`name:`, `trigger:`, `condition:`): the dictionary description we already
     keep in `H.descs` (used by the suggestion list's `#acDesc`) shown on hover over the key,
     not only while typing.
   - **references**: `!secret key` — whether the key exists in the secrets file (and which
     file); `!include file` / `!include_dir_* folder` — exists or not, file size and mtime;
     `filename:` — exists or not. Read-only facts, never the value of a secret.
   - **problems**: a line that has a config-check error or a dictionary warning shows that
     message in the tooltip, so the badge can be read without the errors panel.
   **Done (0.20.0)** — `hoverInfo` + `refHoverAt` in `web/app.js`, `S.states`,
   `S.serviceDesc`, `S.statPaths`, `S.secretKeys`; `/api/states` returns `{entities, states}`,
   `/api/lists` gained `service_desc`, new `POST /api/stat` (paths + secrets key names, never
   values); Settings → Hover tips: `Hold Ctrl` (default) or `On hover`.
   Rules: one line of text for the tip, a second muted line for the detail; nothing is fetched
   on hover — everything comes from data already loaded; the tip never shows a secret value;
   no new element, reuse `#tip` and `refHoverAt`; the pointer must leave the object for the
   tip to go away; a plain hover (no Ctrl) stays silent unless this is switched on in Settings.
7. **Caret and scroll memory** (server-side state). Today only the list of open tabs and the
   active one survive a session (`localStorage["facilis.open"]` = `{tabs: [path], active: path}`),
   and every file opens at line 1. Two things to add:
   - **Open tabs keep their place**: the open set stores the caret (line, column) and the
     scroll offset of each tab, so a panel reload puts the caret back where work was
     happening — not just the tab.
   - **A closed file keeps its place**: a map `path -> {line, col, scroll}`, written when a
     tab is closed (and on tab switch / before unload), read when the file is opened again —
     from the tree, from a link, from the config-check error list. An explicit jump (click on
     an error line, go-to-line) wins over the remembered place.
   **Storage: on the server, per Home Assistant user** — so it follows the account from the
   desktop to the phone and survives a cleared browser. Concretely:
   - one JSON file `/data/workspace.json`, `{ "<user>": { tabs: [{path, line, col, scroll}],
     active, places: { "<path>": {line, col, scroll} } } }`; `<user>` is `X-Remote-User-Id`
     (the Supervisor adds `X-Remote-User-Id` / `-Name` / `-Groups` to every ingress request) —
     fall back to `"local"` when the header is absent (direct port access, tests). Omitting the
     header must not let one user read another's data — but it also cannot be trusted as "no
     user", so an unauthenticated request only ever writes the `"local"` bucket and the app is
     ingress-only by design (only 172.30.32.2 gets in, see `allowed()`).
   - API: `GET /api/workspace` → this user's record (`{tabs, active, places}`); the two writes
     are **deltas**, not whole-blob replaces, so two tabs cannot wipe each other's entries:
     - `POST /api/workspace/place` with `{path, line, col, scroll}` → server merges **only that
       one path** into `places` (read-modify-write under the `Mutex`). Sending one file's place
       never touches another file's, and two tabs on different files never collide.
     - `PUT /api/workspace/tabs` with `{tabs: [{path, line, col, scroll}], active}` → replaces
       the open set and `active`. This is live session state, last-write-wins is expected: it
       describes what one editor window shows right now.
     Small file, both writes off the tokio worker like the other blocking handlers.
   - The front end stops using `localStorage["facilis.open"]` for the tab list and calls the
     API instead: load at boot before restoring tabs, save debounced (~1 s) on open/close/switch
     and on `beforeunload` (fetch with `keepalive` — the page is going away). On tab close it
     also sends the closed tab's `place`. If the API fails (offline, old server), fall back to
     the current `localStorage` copy so nothing regresses.
   - `places` map capped at ~200 files (the server drops the oldest entry when the map is
     over the cap); stale paths are harmless. Same path from two tabs: the last write wins,
     which is not a loss — it is the same file and the newer caret.
   Both parts are still pure view state: no config file is touched, and a corrupt
   `workspace.json` must fall back to the defaults rather than block the editor.

8. **Dictionary coverage — discuss and write down.** Two halves:
   - **Discuss**: how to get *all* the values Home Assistant actually accepts, not only what
     the vscode mirror publishes. Candidates: the installed HA core's own config schemas
     (read from the running instance or its Python), `voluptuous` schemas of every built-in
     integration (`homeassistant/components/*/config.py`, `const.py`, `schema.py`), the
     `hassfest` `config_schema.json` each integration ships, `services.yaml` /
     `translations/en.json` selectors, the `probatio`-style validation tables Core exposes
     via the API. Decide what becomes part of the dictionary and what is fetched live from
     the running instance (the same way `src/schema.rs` already reads custom integrations).
   - **Write down**: a `docs/SCHEMA.md` (or a section of `PLAN-smart-hints.md`) that describes
     the whole pipeline in one place — where every table in `web/ha-schema.js` /
     `web/app-schemas.js` comes from, which script generates it, how to regenerate it, how
     depth 4 is applied, what `kinds`/`enums`/`descs`/`closed`/`extra` mean, what is fetched
     at runtime (`/api/custom-schemas`, `/api/lists`, `/api/states`), and what is known to be
     missing. Today this knowledge only lives in code comments and a short "How data is
     produced" paragraph.

9. **Find in files** (added 27.12.2026). Today `Ctrl+F` searches only the active file
   (`findJump`, the `#findBar` bar). What is missing is a search across the whole `/config`
   tree, the way an IDE does it:
   - **Search**: a query (plain text, with a case-sensitivity toggle from the start), matched
     in every text file under `/config`, skipping the files that are never text or that the
     editor must not read (binaries, the `image`/database blobs, and `.storage`/`.git`), and
     respecting ignore rules the backend already applies. Results grouped by file with one
     snippet line each (`file:line: text`), capped (e.g. 500 hits) so a one-letter query
     cannot freeze the panel. Current file is searched first so its hits sort to the top.
   - **Where**: a new endpoint `GET /api/find?q=…&case=0|1` (or `POST` for a long query list)
     that walks the tree on a blocking thread, same auth guard as the other handlers, and
     returns `[{path, hits: [{line, col, text}]}]`; the front end shows the results in a
     panel (the left sidebar or a bottom panel) with keyboard navigation and Enter to jump
     to that line in the editor — reusing the existing "open file at line" path
     (`openFile` + caret placement already used by `gotoErrLine`/`gotoCheckKey`).
   - **Replace — decide before building**: a replace-in-files is a destructive write across
     many files at once; discuss whether it is wanted and, if yes, only as a dry run that
     lists every file and line to be changed and requires an explicit confirmation before
     writing, with one git commit per operation (the history already versions `/config`).
     `
`-free plain replace only; no regex at first.
   - **Its own key belongs to this phase**: the command is built here, so its shortcut is
     added here as well (to all three sets, like the other actions) — 6b does not carry it.
   - **Out of scope for the first version**: regex, whole-word, glob filters, replace preview
     with diff, searching inside history/git commits.

10. **Full descriptions for keys and entities** (added 29.12.2026, from the user). Today a
   description is one line taken from the JSON Schema (`descs`, cut at 140 chars) and the
   whole text of those 28 cut ones (`descsFull`); entities get only their live state.
   What is wanted is the real documentation text for a key and for an entity — the way the
   HA docs explain it:
   - **Parse the Home Assistant documentation** (the docs site / its Markdown sources, the
     integration pages, `services.yaml`, `translations/en.json`) into per-key and
     per-entity texts; put the parsed files on GitHub (own repository or a `data/` branch),
     so they are versioned and can be fetched by the generator instead of being scraped at
     build time;
   - the dictionary keeps only structure today (`ha-schema.js` is 112 KB); full texts are
     large, so they must be a separate file, loaded lazily (like `mdi-icons.js`) or served
     from the GitHub copy — decide the split and the size budget first;
   - the card that opens on Ctrl+click (`showCard`) is the natural place to show a long
     description; the one-line `descs` stays for the suggestion list;
   - **open questions**: which docs source is stable enough (the docs repo vs the rendered
     site), how to match a docs section to a schema key (titles vs anchors), licensing and
     attribution of the text, how entity descriptions are keyed (by domain, by device
     class, by attribute?).

11. **Hints for boolean keys** (added 29.12.2026, from the user). Where a key's `kind` is
   `bool` the value position gets a list of `true` / `false` (already there) — but nothing
   says what the flag *does*: the suggestion list shows only the two literals and, at best,
   the key's own one-line description. Wanted: when the caret is on the value of a boolean
   key, the list (and the tip) explains the key, and a bare `key:` with no value offers
   `true` / `false` with a short reason for each where the schema or the docs give one
   (e.g. "true — the entity is hidden from the UI").
   - check whether HA's own docs or `translations/en.json` carry per-value texts; if not,
     the text is the key's description and the two literals only need to be reachable
     without typing (Enter on `key:` already adds `- ` for lists — the same for bools);
   - the same question for `enum` values (each literal could carry its own line).

## Not possible (verified)

- `Ctrl+W` (close the editor tab) and `Ctrl+N` (new window): the browser keeps them before the
  page sees a `keydown`. Close-tab is bound to `Alt+W` instead (0.19.1).
- Localized descriptions of schema keys — HA does not ship them.
- Validating an unsaved file as a whole — only blocks through WS `validate_config`
  (triggers/conditions/actions), and only saved configs through `check_config`.
- No official machine-readable schema of `configuration.yaml` exists: validation is Python
  (Probatio since Core 2026.9), exposed only through the API.

## How data is produced and loaded

The full developer picture — architecture, the HTTP API, every hint source, hover tips — is
in [DEVELOPING.md](DEVELOPING.md); this section is only the short version.

- `tools/ha_schema.py` runs **by hand / in CI, never at runtime**: it downloads the HA
  configuration JSON schema and writes `web/ha-schema.js` (keys, enum values, descriptions,
  and from phase 1 `kind`). Committed to the repository.
- `web/ha-schema.js` and `web/ac-yaml.js` are embedded into the Rust binary at build time
  (`rust-embed` over `web/`). At page load the browser just executes them as scripts —
  no parsing of the schema happens on each editor start.
- Live data (entities, services, platforms) comes from the HA API on demand and is cached
  for the session; the YAML document itself is not parsed for hints — the context is
  computed from the text around the caret.
