# Changelog

## Unreleased

- **CodeQL: the language loader only accepts a plain `?v=<version>` query string.** The i18n
  loader copied the query string of its own script URL into the generated `<script>` tag; it is
  now checked against a whitelist (`?v=[0-9A-Za-z._-]+`) before it is written.
- **CodeQL: dropped a no-op `replace` in the YAML key check.** `next.replace(/\.\*$/, ".*")`
  replaced a `.*` suffix with itself, so the condition was just `H.tree[next]` — now it is
  written as that.

- Docs: the installation section now states the requirement — Home Assistant 2026.12 or newer
  (`homeassistant: 2026.12.0`), and that older versions (2025.8+) lose the live trigger and
  condition platform lists, so the smart hints fall back to the built-in dictionary.

## 0.28.0

Review fixes and the test-coverage pass of 29.12; backend tests 95,
front-end 8183.

- **A save commits the text the editor wrote, not whatever is on disk when git runs.** A save
  now builds its commit in a private index from HEAD plus that one blob (`Git::commit_blob`);
  a Home Assistant write between our file write and the commit stays unstaged instead of
  slipping into the history under our message.
- **`POST /api/restore` takes `expect` like a save** and answers `409 conflict` when the file
  on disk changed since the tab was opened; the history dialog asks before overwriting.
- **An unknown commit hash is `404 not_found`** instead of `500 git_failed` (restore and diff
  with a bogus or pruned hash).
- **`sync_exclude` commits the dot-file removal from a temporary index** built from HEAD, so an
  already-staged change elsewhere is not taken into the migration commit.
- **`log_level` now does something**: a small stderr logger (`src/log.rs`) drops lines below
  the configured threshold (`debug` adds startup details, `info` keeps the single start line,
  `warning`/`error` quiet the rest); the Home Assistant call failures are `warning` lines.
- **The workspace has its own mutex and is written atomically** (tmp + rename) — a slow config
  check or reload no longer blocks caret and tab saves, and a torn write cannot lose every
  user's workspace.
- **`GET /api/custom-schemas` reads the disk off the tokio worker** (`block()`), like every
  other handler.
- **Static assets obey the ingress rule too** (`static_fallback` runs the same guard as the
  API: a LAN address gets 403, not the HTML).
- CI: `clippy -D warnings` in the test job, `feature/**` branches trigger CI, and a test keeps
  `facilis/config.yaml`, `Cargo.toml` and `Cargo.lock` on the same version.
- Tests: 86 backend (was 80) and 8110 front-end assertions (was 7581). The XSS surface is
  now covered: every `innerHTML` in `app.js` is either empty, a constant icon table or the MDI
  svg path, and the path is filtered by `svgPathOk` (path-data alphabet only) before it reaches
  the DOM — a payload like `M0 0"/><img onerror=…>` is dropped. Highlighting, the error block and
  the schema warnings keep user text escaped.
- **A new file can no longer be created inside an excluded path through a symlink folder.**
  `fs::resolve` now checks the canonical parent against `is_excluded_rel`, so `pkg2 -> .storage`
  refuses write/mkdir/rename (it used to answer 200 and create the file).
- **Invalid YAML at the end of a file without a trailing newline is reported again**
  (`a: [1,2` returned zero errors and was saved); the reported line is clamped to the last real
  line.
- **`/api/workspace/tabs` and `workspace/place` are capped** (100 tabs, 512-char paths) with
  400 `bad_request`; `err_workspace_failed` is translated in all 23 languages.
- `POST /api/stat` and `GET /api/custom-schemas` have tests now (they had none).
- **Docs catch up with the features**: hover tips (entity state, service and schema-key
  description, `Ctrl+click` card), the `Ctrl+click` reference jump and the editing commands
  (delete/duplicate line, comment, format) are in the feature list; the `icon:`/`mdi:`
  preview sentence and the `www/` and syntax-check limits are now in all six DOCS files
  (de/fr/nl/zh-Hans were missing them). README got the hover tips, editing commands and the
  `mdi:` preview mention too.

## 0.27.2

- **`docs/SCHEMA.md`**: how every dictionary and the icon data are produced — the generators
  (`tools/ha_schema.py`, `tools/app_schemas.py`), the runtime reader for custom integrations
  (`src/schema.rs`), the icon files (`web/mdi-icons.js`, `web/mdi-popular.js`) and how Home
  Assistant's own `static/mdi` is used for the rest of the previews. Includes the limits that
  are known on purpose (schema holes, `closed` tables, HA's larger MDI set).
- `tools/mdi_icons.js` now generates both `mdi-icons.js` and `mdi-popular.js` from `@mdi/js`
  (the popular names moved out of a throwaway script); it lists the names it could not find.

## 0.27.1

- **Ctrl+hover over an `mdi:` name shows the icon** in the tip, with the same preview the `icon:`
  hint uses (built-in paths for the popular icons, Home Assistant's own `static/mdi` for the rest;
  the tip redraws by itself when the path arrives). Nothing is requested on a plain hover.

## 0.27.0

- **`icon:` hints with a preview.** Typing `icon: ` offers `mdi:*` names from the MDI list
  (7 447 names, loaded lazily on first use — `web/mdi-icons.js`, ~120 KB, so the panel start
  does not pay for it). Each row shows the icon itself: paths of ~230 popular icons are built
  in (`web/mdi-popular.js`, 70 KB, no network), the rest are read from Home Assistant's own
  `static/mdi/<hash>.json` on demand (index `static/mdi/iconMetadata.json`), cached per name.
  The whole `mdi:name` token is replaced on accept, and prefix filtering works after `mdi:`.
- If Home Assistant's static is unreachable (older/newer layout), the row simply has no
  preview — the names and insertion still work.

## 0.26.0

- **Translations are one file per language.** `web/i18n.<lang>.js` (23 files, ~6 KB each)
  replaces the single 166 KB `web/i18n.js` table; `web/i18n.js` is now the engine (`LANGS`,
  `matchLang`, `t()`, the loader) and pulls in only the language in use, plus English as the
  fallback. The panel loads ~160 KB less on every start, and adding a language means adding
  one file and one entry in `LANGS`.
- No server change: the version query (`?v=`) that `index.html` already gets is passed on to
  the language script.

## 0.25.2

- **Docs: the limits of the `www/` hints are written down.** The path-list hints list only
  the files directly in `www/` (a module in a subfolder is not offered), and the list is read
  once per panel session (new files appear after a reload). Added to DOCS.md, README.md and
  docs/DOCS.ru.md.

## 0.25.1

- **List items of path-list keys complete from `www`.** After `- ` under `extra_module_url` (or
  `extra_html_url`, `extra_js_url_es5`) the list shows the `/local/...` files of the `www`
  folder (filtered by extension: `.js` for `*_module_url`, `.html` for `*_html_url`). The
  folder is read once, on first use; the word keeps `/` so a typed prefix replaces the path
  whole.

## 0.25.0

- **Phase 5f: Enter on a list key starts its item.** Keys the dictionary marks as lists
  (`extra_module_url`, `extra_js_url_es5`, `trusted_proxies`, `trusted_networks`,
  `allowlist_external_dirs/urls`, `cors_allowed_origins`, plus every `kind: array` key) now
  put `  - ` on the next line when the value after the colon is empty — the caret lands right
  where the value hints already appear. Enter on an existing scalar item continues the list
  at the same indent; a mapping item (`- trigger: state`) keeps its deeper newline.
- `web/ha-schema.js` gains `lists`; `isListKey` is exposed by the YAML module.

## 0.24.5

- **A click on `..` (or on a folder) keeps the picker open.** The row's mousedown bubbled to the
  document; by then the row was already detached by the list rebuild, so the
  outside-click handler took it for a click elsewhere and closed the list. The row handler
  now stops propagation.

## 0.24.4

- **`..` no longer closes the picker when the edited file sits in the config root.** With an
  empty base folder the walked path got a leading slash (`/packages/sub`), the folder cache
  missed it, and the list closed. The path is now joined without that slash.

## 0.24.3

- **A selection is replaced by the chosen suggestion.** The list used to replace only the
  word before the caret, so selecting a value and picking from the list left the old text
  under the new one. A selection (one value, a line, several lines) now goes away as a
  whole; the rest of the file is untouched.

## 0.24.2

- **`!secret` is offered for every key**, not only for the 54 keys the dictionary happens to
  describe: Home Assistant resolves that tag in any scalar value, and real configs use it on
  `url:`, `password:`, `token:` and the like, which the schema does not know. The secret
  names are completed after it as well. A prefix that matches no secret keeps the list open
  with the muted "nothing to pick here" row.

## 0.24.1

- **`!include_dir_*` no longer closes its list when the folder has no subfolders.** The dir
  tags list folders only, so a folder with just files gave an empty list and the picker
  looked broken. A muted `nothing to pick here` row now shows instead, and the same happens
  when a typed prefix matches nothing.

## 0.24.0

- **The tag picker walks folder by folder instead of expanding a tree.** Enter (or Right)
  on a folder replaces the list with that folder's content and a `..` row steps back up;
  Left also goes up. Indentation was not enough to see the nesting, and one level at a time
  scales to any depth. The picker helper `pickupRows(dir, exts)` is now one folder level.
- `!include_dir_*` still inserts the folder with Enter; `!include` walks into it.
- The hint line under the list reads `↑↓ move · → enter folder · ← up · Enter/Tab insert`.

## 0.23.4

- **The picker keeps its selected row** when a folder is opened or closed with the arrows:
  the list is rebuilt on every toggle, and the selection no longer jumps back to the first
  row. A different typed word still starts from the top.

## 0.23.3

- **`!include_dir_*` accepts a folder**: the folder is the value there, so Enter or Tab now
  inserts it (a plain `!include` still opens the folder in place, since its value is a file).
- **Arrows drive the picker tree**: Right opens a folder, Left closes it — the usual IDE
  behaviour — and a line under the list says so. An open folder with nothing inside shows an
  `folder is empty` row instead of looking like nothing happened.

## 0.23.2

- **Enter on a `!secret` key inserts it.** The secret rows were plain strings, not picker
  rows, so the list was not treated as a tree and Enter became a newline. They now have the
  same `{text, path, isDir, depth}` shape as the folder rows, so Enter and Tab accept them.

## 0.23.1

- **Fixes the tag-argument picker**: the list opens right after the tag is chosen (the retry
  after loading the folder used the "auto" mode, which refuses to reopen a closed list), and
  the keyboard now drives it — Enter or Tab takes the highlighted row, Enter on a folder
  opens it in place, Shift+Tab still indents out of the list.

## 0.23.0

- **Phase 5b: the argument of a YAML tag is completed from the config folder.** After
  `!include ` the list shows the folders and `.yaml`/`.yml` files of the folder the file is
  in; `!include_dir_* ` lists folders only; `!secret ` lists the key names of `secrets.yaml`
  (names only, never the values). Folders open in place with Enter/click (the same popup,
  indented), a file or a key is inserted, the argument is written relative to the file's
  folder — that is how Home Assistant resolves `!include`. Typing narrows the list; the
  folder listing comes from the already cached tree, the secrets file from `/api/stat`.
- The folder picker is a separate helper `pickupRows(dir, exts, expanded)` so another
  picker can reuse it: the extensions to show are a parameter (`null` = folders only).

## 0.22.1

- **The file tree gets the same custom scrollbar as the editor**: the native bar is hidden, a
  thumb sized from `scrollHeight`/`clientHeight` sits in its own lane, dragging it scrolls,
  clicking the lane pages, the wheel and keyboard still work natively. The list keeps room on
  the right so labels do not run under the thumb.

## 0.22.0

- **Every file type the editor opens now has highlighting and its own icon.** The 17 types
  (`.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`,
  `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml`) get a tree icon and a language for
  `hlLine`: Markdown (headings, code spans, lists, quotes), shell and JavaScript (strings,
  comments, keywords, numbers), `conf/cfg/ini/env/toml` (sections, `key = value`), CSV, HTML
  and XML (tags, attributes, comments), CSS (selectors, properties, comments), plain text.
- Syntax checking (errors that block a save) stays for YAML and JSON only; the rest are
  highlighted but never rejected.
- Docs and README list the types and say which ones are validated.

## 0.21.5

- **The Ctrl+click hint is on a service and a schema key too, not only on an entity.** Their
  second line used to repeat the key (`trigger`) and gave no sign the hint opens the full card.

## 0.21.4

- **`index.html` now loads the scripts and the stylesheet with the version in the query
  string** (`app.js?v=0.21.4`). Browsers cache an ingress URL hard enough to keep serving an
  old `app.js` even after the add-on is updated; a new URL per release cannot be served from
  that cache.

## 0.21.3

- **Updated front-end files are served fresh.** `web/*.js` and `style.css` went out without
  any cache header, so after an add-on update the browser kept the old scripts and a new
  feature looked absent (the new `Ctrl+click — show description` line, for one). Static
  assets now carry `cache-control: no-cache`.

## 0.21.2

- **The entity hover tip says what Ctrl+click does.** Its second line is now
  `Ctrl+click — show description` (localized) instead of the friendly name: the name moved to
  the card title, where it belongs.

## 0.21.1

- **The hover tip no longer stays behind when the text moves under a still pointer.** Releasing
  Ctrl or scrolling the wheel used to leave the tip, the underline and the highlight hanging
  over stale text (no `mousemove` fires when only the wheel turns). Both now hide the tip;
  `On hover` mode keeps it until the pointer moves or the wheel turns.

## 0.21.0

- **Ctrl+click opens a full card for a hover tip.** The tooltip is one short line, so a cut or
  crowded description could not be read. Ctrl+click on an entity, a service or a schema key
  opens a window: the title (the entity's friendly name or the key), the whole text we have
  (it scrolls), and Close (Esc or a click outside also close it).
- The dictionary generator now also keeps the uncut text of the 28 descriptions the one-line
  `descs` had to trim at 140 characters (`descsFull` in `web/ha-schema.js`).

## 0.20.1

- **A click outside the suggestion list closes it.** The list used to stay open after a click
  elsewhere in the panel, so arrow keys and Enter kept steering it. A mousedown outside `#ac`
  now closes it; a click on an item still picks it (that mousedown runs first and closes the
  list itself).

## 0.20.0

- **Phase 6c: hover tips.** Hover (with Ctrl held, or on plain hover when Settings → "Hover tips"
  says so) and the tip answers "what is this?" for the object under the pointer, from data
  already loaded — nothing is fetched on hover:
  - **entity_id** (`light.kitchen`): the live state with its unit, then the friendly name and
    the last change. `/api/states` now returns a compact state per entity next to the id list.
  - **service** (`light.turn_on`): the description Home Assistant sends in `get_services`
    (`/api/lists` gained `service_desc`).
  - **reference** (`!secret key`, `!include file`, `!include_dir_* folder`, `filename:`): the
    key is in the secrets file (or not), the file exists with its size and mtime (or not).
    New `POST /api/stat` answers path facts and the **key names** of a secrets file — values
    never leave the server. Asked on file open and after a save.
  - **schema key** (`mode:`, `trigger:`): the dictionary description, now on hover as well as
    in the suggestion list.
  - **problem**: a line with a syntax error or a dictionary warning shows that message.
- **Settings → Hover tips**: `Hold Ctrl` (default, the previous behaviour) or `On hover`.

## 0.19.3

- **Phase 5a: YAML tags as value hints, only where the schema allows them.** Type `!` after a
  key and the list offers the tags for that key: block keys (`sensor:`, `automation:`,
  `mqtt:`) get `!include` plus the `!include_dir_*` forms the Home Assistant JSON Schema names
  for them; scalar keys (`mode:`, `entity_id:`, `enabled:`) get `!secret` only; a key the
  dictionary knows nothing about gets no list. After accepting a tag the editor adds the space
  for its argument. `web/ha-schema.js` carries the new `tags` map (generated by
  `tools/ha_schema.py`).

## 0.19.2

- **Editing commands no longer open the hints window.** After `Alt+Shift+F` (or delete line,
  duplicate line, toggle comment) the suggestion list popped up over the result; the commands
  now close it instead, and the next typed character brings it back as usual.

## 0.19.1

- **Closing a tab is `Alt+W`, not `Ctrl+W`.** The browser keeps `Ctrl+W` for closing the whole
  window, so the key could never reach the editor; `Alt+W` works in both key sets and in
  Custom. `Ctrl+W` is no longer listed as a binding.

## 0.19.0

- **Phase 6b: editing commands with keys.** Four new actions, all in the shortcut list and in
  all three key sets (VS Code / IDEA / custom):
  - **Delete line** — `Ctrl+Shift+K` (VS Code), `Ctrl+Y` (IDEA). Removes every line the
    selection touches and keeps the caret column.
  - **Duplicate line** — `Alt+Shift+↓` in both sets. Repeats the selected lines below and puts
    the caret on the copy.
  - **Toggle comment** — `Ctrl+/` in both sets. Prefixes every non-empty line of the selection
    with `# ` (YAML and Python) and strips it again on a second press; JSON has no comments and
    is left alone.
  - **Format document** — `Alt+Shift+F` (VS Code), `Ctrl+Alt+L` (IDEA). JSON is re-indented;
    YAML only loses trailing blanks and gets a final newline — no YAML formatter is bundled.
  All four push an undo snapshot first, so `Ctrl+Z` takes them back.

## 0.18.10

- The Ctrl+hover tooltip on an `!include_dir_*` folder says "Ctrl+click opens the directory for
  viewing" instead of the file wording.

## 0.18.9

- **A tooltip next to the pointer** on Ctrl+hover over a reference: "Ctrl+click opens the file
  for viewing and editing". It follows the mouse while the pointer stays on the reference and
  stays inside the code area.

## 0.18.8

- The Ctrl+hover underline is dotted, matching the links in the status bar.

## 0.18.7

- **Ctrl+click understands the Zigbee2MQTT secret form** `password: '!secret.yaml mqtt_password'`
  and its absolute variant `'!/config/secrets.yaml key'`: the tag names the secrets file, which is
  looked up next to the current file first (`zigbee2mqtt/secret.yaml`), then from `/config`.
  `secrets.yaml` is no longer the only place a secret is looked for.

## 0.18.6

- **Hovering a reference with Ctrl held** underlines it and switches the cursor to a hand,
  so Ctrl+click is discoverable without trying it.

## 0.18.5

- **Ctrl+click is listed among the shortcuts** (Ctrl+Shift+P panel and the Shortcuts tab of
  settings) as "Go to source". It is a mouse gesture, so it is shown read-only in every set
  including Custom — there is no key to rebind.

## 0.18.4

- **Ctrl+click goes to the source of a reference** in YAML: `!secret name` opens
  `secrets.yaml` with the caret on that key, `!include file.yaml` opens that file,
  `!include_dir_* folder` expands the folder in the tree, `filename: /config/...` opens the
  file when it exists. Paths are looked up first next to the current file, then from
  `/config`; a plain click is untouched (it only places the caret).

## 0.18.3

- **Settings dialog is split into tabs**: *General* (theme, indent guides, font size, language,
  suggestions) and *Shortcuts* (the key set selector plus the list of that set). A preset set
  (VS Code, IDEA) is shown read-only; the custom set shows the same list with clickable
  cells to rebind a combination.

## 0.18.2

- **Ctrl+Space goes through the keymap**: the suggestions key was checked directly in the
  editor's key handler, so rebinding "Suggestions" in the custom set left Ctrl+Space working
  too. Now the handler asks the keymap, so a rebind moves the key for real (and the IDEA set
  keeps Ctrl+Space as well).

## 0.18.1

- **F8 / F2 walks every problem, not only the config check**: the open tab's own entries come
  first (syntax errors and dictionary warnings), then the config check of the whole
  configuration; the next or previous one wins and the walk wraps around. A place named twice
  (a syntax error that also shows up in the config check) is one entry.

## 0.18.0

- **Keyboard shortcut sets**: `VS Code` (default), `IntelliJ IDEA`, and a **custom** set that
  starts as a full copy of the default list, so every action is visible and editable — the
  editor rebinds one combination per action and never touches the built-in sets.
- New actions with keys: **go to line** (`Ctrl+G`, `line` or `line:column`), **next/previous
  config check error** (`F8`/`Shift+F8` in VS Code, `F2`/`Shift+F2` in IDEA), **next/previous
  tab** (`Ctrl+PageDown`/`Ctrl+PageUp`, or `Alt+→`/`Alt+←` in IDEA), and **shortcut list**
  (`Ctrl+Shift+P`). Redo is `Ctrl+Y` in VS Code and `Ctrl+Shift+Z` in IDEA.
- The shortcut list (`Ctrl+Shift+P` or the `?` button in the toolbar) shows the combinations
  of the keymap in effect; the settings dialog has the set selector and the custom key editor
  (press a combination to bind it).
- Keys are read by physical code, so they work in any keyboard layout.

## 0.17.1

- **Scrolling without moving the caret is now remembered too.** 0.17.0 saved the place on
  caret moves (click, keys, select) only, so scrolling to line 70 and closing the tab saved
  the old offset and the file reopened at the top. The textarea's `scroll` event now records
  the offset and saves the place 1.2 s later, and the remembered offset is applied **after**
  the caret is restored (setting the selection scrolls the textarea to the caret, which
  discarded the saved offset).

## 0.17.0

- **The workspace follows the Home Assistant user**: which tabs are open, which one is active
  and where the caret was in each file are now kept on the server, in `/data/workspace.json`,
  keyed by `X-Remote-User-Id` (the Supervisor sends it with every ingress request; a request
  without it uses the `local` bucket). Open the panel on the phone and the same tabs come
  back at the same lines — `localStorage` stays as the offline copy.
- API: `GET /api/workspace` → `{tabs: [{path, line, col, scroll}], active, places}`;
  `POST /api/workspace/place` `{path, line, col, scroll}` merges **one path** into `places`
  (a delta: two tabs on different files never wipe each other's place);
  `POST /api/workspace/tabs` `{tabs, active}` replaces the open set. `places` is capped at
  200 files (the oldest write is dropped first).
- The editor restores the caret (line and column) when a tab opens again and scrolls to the
  saved offset; the place is written when the caret moves (debounced 4 s), when a tab is
  closed, and on `beforeunload` with `keepalive`. A corrupt `workspace.json` falls back to
  the defaults instead of blocking the editor.

## 0.16.8

- **Package names inside `homeassistant: packages:` are no longer a dead end for hints**:
  the dictionary tree has no level for the user-chosen package name, so
  `packages: my_pkg: mqtt: sensor:` found nothing after the package name and the editor
  fell back to the file's top-level keys. The tree walk now skips one level after
  `packages`. Works for a package file too (the same tree, without the wrapper).
- README lists smart hints and the new `schema.rs` / `app-schemas.js` / `app_schemas.py`.

## 0.16.7

- **Typo check where the dictionary is complete**: a key that the schema does not list is now
  shown as a warning (amber, in the error block, clickable to its line) for
  - `zigbee2mqtt/configuration.yaml` — its JSON Schema enumerates every allowed key
    (`bogus_option: 1` under `mqtt` is flagged; `version:` is allowed although the schema has
    no such property, zigbee2mqtt writes it itself);
  - custom integrations whose voluptuous schema rejects unknown keys (no `ALLOW_EXTRA`).
  Home Assistant's own config is never checked this way: half of its keys are user-chosen
  names, and the dictionary is not exhaustive. Named entries (`devices: '0xabc':`) are user
  names and are never flagged either.
- Dictionary tables get `closed` (paths whose key list is exhaustive) and `extra` (keys the
  app writes itself); `tools/app_schemas.py` derives `closed` from the schema
  (`properties` without `patternProperties`/`additionalProperties`) and follows `patternProperties`
  into `devices.*`, so those entries get hints too.
- Opening a file now runs the check at once (errors and dictionary warnings show up before
  the first keystroke).

## 0.16.6

- **Warnings from the config check are shown**: Home Assistant returns them in the same shape as
  errors (an invalid option in a non-core integration, a missing platform, a failed package).
  A valid config with warnings now shows `HA config: valid · warnings: 2` in the status bar;
  a click opens the same list as for errors — place + message, clickable to jump to the line,
  under a `warnings (N)` heading. Errors and warnings are parsed by one function
  (`parseCheckText`).

## 0.16.5

- **Duplicate keys inside a block are no longer reported on the wrong lines**: serde prefixes a
  nested duplicate with its path (`frontend: duplicate entry with key "port"`) and points at the
  first key, so the `duplicate entry` check missed it and the editor showed "duplicate key" on
  the lines above the actual duplicate (`frontend:` with `port:` twice highlighted `enabled` and
  the first `port`). Duplicates are skipped like Home Assistant's own parser does.

## 0.16.4

- **Config check errors are clickable**: the popup splits Home Assistant's text into entries
  with the place it names — `at packages/x.yaml, line 12` and the YAML parser's
  `in "/config/packages/x.yaml", line 5, column 25` — and a click opens that file and puts the
  caret on the line. Errors without a place stay plain text; warnings are shown as before.

## 0.16.3

- **Live data refreshes without reopening the panel**: coming back to the panel window
  (`focus` / `visibilitychange`) re-reads entities, services and trigger/condition platforms,
  at most once per 30 s — so a device or integration added in another Home Assistant tab shows
  up in the suggestions at once. The tree **Refresh** button re-reads the live lists too.
  No polling timers: an open panel that nobody touches makes no requests.

## 0.16.2

- **Values from the live Home Assistant**: the add-on opens one WebSocket connection to Core
  (`/core/api/websocket` through the Supervisor proxy) and answers `GET /api/lists` with the
  services (`light.turn_on`), the trigger platforms and the condition platforms of the installed
  version — 283 / 201 / 155 on a stock install.
  - `action:` / `service:` complete with real service names;
  - `trigger:` / `platform:` and `condition:` complete with the live platforms, including the
    new-style ones (`light.turned_on`, `zone.entered`) that the static dictionary never had;
  - the legacy names (`state`, `time`, `sun`) stay from the static dictionary, the live list is
    merged in.
- Dependency: `tungstenite` (blocking WebSocket client, handshake only — the proxy is plain `ws://`).

## 0.16.1

- **Deeper keys in packages**: the Home Assistant dictionary now goes 4 levels down
  (`homeassistant.packages.mqtt.sensor` → `availability_topic`, `device_class`…), and a named
  entry inside a package resolves (`homeassistant.packages.input_boolean.my_flag` →
  `icon`, `initial`, `name`). The Zigbee2MQTT dictionary goes 4 levels deep too.
- The `*` lookup used the parent path instead of the key's own path, so `input_boolean: my_flag:`
  under `packages:` fell back to the package keys.

## 0.16.0

- **Custom integrations get a dictionary too**: the server reads
  `custom_components/*/config/schema.py` (else `__init__.py`) — a voluptuous `CONFIG_SCHEMA` — and
  returns its keys, nested blocks, value kinds and the comments as descriptions
  (`GET /api/custom-schemas`). A package file whose top-level key is the domain
  (`packages/auth_oidc.yaml`) then completes with that integration's own keys: `client_id`,
  `discovery_url`, `features` → `automatic_user_linking`, `force_https` (true/false),
  `network` → `tls_verify`, `roles` → `admin`… — whatever is installed in this instance.
- `src/schema.rs` parses the Python schema (voluptuous markers, wrapped arguments, constants
  from `config/const.py`); the front loads the tables once at boot and picks the one matching
  the file's top-level key.

## 0.15.1

- `web/index.html`: script tags tidied (stray `<` characters introduced while adding the
  schema tables).

## 0.15.0

- **Other apps' config files get their own dictionary**: `zigbee2mqtt/configuration.yaml` (and any
  other file matched by path) now completes with the keys of that project's own JSON Schema —
  `mqtt:` → `base_topic`, `server`, `keepalive`, `version`…, `serial:` → `port`, `adapter`,
  `baudrate`, `advanced:` → `channel`, `pan_id`, `log_level`…, with descriptions under the list.
- `tools/app_schemas.py` builds `web/app-schemas.js` from `zigbee2mqtt/lib/util/settings.schema.json`
  (14 root keys, 13 paths, 84 value kinds, 5 enums, 87 descriptions); `syncSchema(path)` in the
  editor switches the dictionary per open file and falls back to the Home Assistant schema.

## 0.14.9

- **Named-entry blocks** (`input_boolean:`, `input_number:`, `input_text:`, `counter:`, `timer:`,
  `group:`, `script:`, `alert:`, `compensation:`, `panel_iframe:` …): the schema tree now stores
  their entry keys under the `*` segment, so inside `input_boolean: → my_flag:` you get `icon`,
  `initial`, `name`, and inside `timer: → my_timer:` `duration`, `restore`, `icon`, `name`.
  329 tree paths (was 245), `web/ha-schema.js` 69 KB.

## 0.14.8

- **Integration blocks get their own keys**: the schema now carries a key tree of the whole
  configuration (245 paths, up to three levels deep), so inside `mqtt:` you get the MQTT
  platforms (`sensor`, `climate`, `light`…), inside `mqtt: → sensor:` the 30 MQTT sensor keys
  (`state_topic`, `value_template`, `device_class`…), inside `template: → sensor:` the template
  keys, and so on. `web/ha-schema.js` grows to 60 KB.
- Only list/automation contexts keep the built-in automation, trigger and condition key sets.

## 0.14.7

- **Enter is a newline again after the list appeared by itself**: a list that opened from typing
  or from a new line is only a hint — Enter goes on to a new line. Enter accepts the highlighted
  item only when the list was asked for (Ctrl+Space) or a word is being typed.

## 0.14.6

- **Typing brings the suggestions back**: a keystroke opens the list for the word being typed
  again (it only stayed closed after a value was accepted); Enter on a fresh line still opens it.

## 0.14.5

- **Enter inserts a newline again**: on a complete value (`mode: single`) Enter no longer reopens
  the list; the list reopens with **Ctrl+Space** at any position, or with Enter while the value
  is still incomplete (`mode: `, `mode: q`).

## 0.14.4

- **Arrows + Enter now insert the highlighted item**: in a value list the word is empty, and Enter
  used to accept only when something was typed — so the first item was always inserted.
- **A closed value list can be reopened**: Enter in the value of a key with a fixed set of values
  opens the list again (also right after picking a value or closing with Esc).

## 0.14.3

- **The suggestion list stays open after the typed word is erased** — an open list keeps filtering
  with an empty word instead of closing; Enter opens it again as before.

## 0.14.2

- **The suggestion list no longer vanishes while typing**: a filter that matches nothing keeps the
  full list instead of closing the popup, so the window stays under the caret.
- **List items (`- platform: state`) get the keys of their trigger/condition/action** instead of
  the automation-level keys.

## 0.14.1

- **Accepting a key now writes `key: `** (with the colon and a space) and immediately opens the
  value list for that key — Enter again picks a value.
- **Values are reachable again**: Enter with the caret in the value of a key that has a fixed set
  (`mode:`, `enabled:`, `entity_id:`, `trigger:`…) opens the value list instead of adding a newline.
  When the typed value is already a valid one, Enter is a newline as usual.

## 0.14.0

- **Typed schema dictionary** (`feature/smart-hints`): each key now carries its value kind —
  `enum`, `bool`, `entity`, `number`, `string`, `array`, `object`. The completion list follows
  the kind: `mode:` → enum values, `enabled:` → `true`/`false`, `entity_id:` → live entities,
  `max:`/`alias:` → nothing. Entities no longer appear in boolean or numeric fields.
- `tools/ha_schema.py` classifies the kinds from the Home Assistant JSON Schema; `web/ha-schema.js`
  grows to ~20 KB (no new dependency).

## 0.13.3

- **Suggestions are an experimental setting, off by default**: Settings → "Suggestions
  (experimental)" turns key/value/entity suggestions on (stored in the browser); while off, Enter
  never opens the list.

## 0.13.2

- **Error items show the line and column** next to the error title again (was only in the hover
  tooltip).
- **Enter is a newline again**: it inserts the line and, if the block has keys, opens the suggestion
  list for the fresh line; Enter on that empty line is another newline, Enter after a typed word
  accepts the suggestion.
- **No suggestions inside an unclosed quoted string** on the line (`message: "sensor.`).

## 0.13.1

- **Suggestions open on Enter**: no popup while typing; press Enter on a word to see what fits
  (keys, enum values, entity_id…), pick with the arrows, Enter accepts, Esc closes. While the list
  is open it keeps filtering as you type.
- **The error block no longer covers the editor by default**: it opens and closes by a click on
  `errors N` in the status bar (dotted underline shows it is clickable); all error lines stay
  highlighted in the editor.

## 0.13.0

- **Schema descriptions under the completion list**: the selected key gets a one-line explanation
  from the Home Assistant schema (e.g. `entity_id` — "The entity (or entities) to execute this
  service call on."), so a key can be recognised without leaving the editor.
- `web/ha-schema.js` now carries the descriptions too (18.9 KB instead of 5.2 KB, still no
  validation rules); `tools/ha_schema.py` trims them to the first line without URLs.

## 0.12.9

- **YAML key autocompletion from the Home Assistant JSON Schema**: typing at a key position offers
  the keys of the block you are in — `trigger:`/`platform:`/`entity_id:` inside `triggers:`, the
  particular trigger's keys after `- trigger: state`, `service`/`delay`/`choose` in an action block,
  `mode:` values (`single`, `queued`, …), top-level keys at the root. Entity `entity_id` values
  still complete inside values.
- The schema data (`web/ha-schema.js`, 5 KB: keys and enum values only) is generated by
  `tools/ha_schema.py` from the Home Assistant configuration JSON Schema (the one used by
  `vscode-home-assistant`, MIT).

## 0.12.8

- **Autocompletion only where it makes sense**: entity suggestions come from a per-language module
  (`web/ac-yaml.js`), so JSON and other files no longer show the entity list; a new language is a
  new module, `acUpdate` picks it by the file type.

## 0.12.7

- **Syntax errors: all of them, not the first one.** `syntax.rs` now finds one error per line, up to
  five (blank the line, parse again); JSON keeps the first error because its positions cascade.
- **New error block above the status bar**: every error as its own item (translated title +
  parser message), a click jumps to the line, the item whose line holds the caret is marked; an
  error item leaves the block as soon as the error is fixed.
- **All error lines are highlighted** in the editor (was: only the first).
- **Status bar**: `errors N` in red or `syntax ok` in green instead of the line/column text.

## 0.12.6

- **YAML: keys inside list items are highlighted again** — `- trigger: time`, `- platform: state`
  and the like (`trigger`, `platform`, `service`, …) are keys, not plain text; the dash is drawn
  as the list marker. Regression test added.

## 0.12.5

- **Prebuilt images on ghcr.io**: `image: ghcr.io/vadimkryuchkov/facilis` in `config.yaml`, so
  Home Assistant installs the app from the repository without building it on your machine. The
  `Build image` workflow builds the binary for each architecture on a release and publishes the
  amd64 and aarch64 images with a multi-arch manifest.

## 0.12.4

- **aarch64 is back in `arch`**, and this time it works: the ARM binary is cross-built for musl,
  both `facilis-amd64` and `facilis-aarch64` live in the app folder, and the Dockerfile copies the
  right one to `/usr/bin/facilis` based on `BUILD_ARCH`. `tools/build.sh` builds both.

## 0.12.3

- Contact address `vadim@levia.team` in "Help and support" of `DOCS.md` and its translations, and
  as `maintainer` in `repository.yaml`.

## 0.12.2

- **App documentation rewritten in English** along the sections the store expects: installation,
  both options with examples, permissions and why they are needed, limitations, help and bugs,
  license.
- **Translated documentation** in `docs/DOCS.ru.md`, `.de.md`, `.nl.md`, `.fr.md`, `.zh-Hans.md`,
  linked to each other from the top of every file.
- **Option labels** (`translations/`) in six languages: en, ru, de, nl, fr, zh-Hans.

## 0.12.1

- **Easter egg: Klingon (tlh)** as the 23rd locale, all interface keys translated. The translation
  is invented; it is marked with a comment in `web/i18n.js` and listed in `schema.language`.

## 0.12.0

- **Interface in 22 languages**: ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk,
  hu, fi, zh-Hans, zh-Hant, ja, ko, chosen after the Home Assistant installation statistics. All
  keys translated, placeholders and line breaks checked by tests.
- Language is taken from `localStorage`, then the `language` option (any locale code), then the
  browser language; tags are normalised (`de-AT` → `de`, `zh-CN` → `zh-Hans`, `zh-TW` → `zh-Hant`).

## 0.11.5

- **Own mark in the sidebar**: `panel_icon: facilis:mark`, a single-path silhouette in
  `currentColor`, so the sidebar text colour applies. The app installs the icon module to
  `/config/www/facilis-icons.js` itself; Home Assistant needs
  `frontend: extra_module_url: [/local/facilis-icons.js]` once.
- **App icon and logo** are the colour logo on a light backdrop, so the dark burgundy layer stays
  visible on dark themes. Generator: `tools/icons.py`.

## 0.11.4

- Row actions in the file tree: neutral fade gradient instead of a coloured shadow.

## 0.11.3

- Multi-line YAML scalars that do not start with `|` or `>` (plain and quoted) are highlighted on
  every line, not just the first.

## 0.11.2

- Block scalars (`|`, `>`, `|-`, `|+2`, including inside list items) are highlighted for the whole
  block, until the indentation returns to the key.

## 0.11.1

- Service files are matched by extension instead of substring: `foo.logic.yaml`,
  `my.db-notes.yaml` and `arch.tar.yaml` are ordinary Home Assistant packages and are shown, edited
  and tracked again. Hidden are still only the real service files: `*.db`, `*.db-shm`, `*.db-wal`,
  `*.db-journal`, `*.log`, `*.log.<N>`, `*.log.gz`, `home-assistant.log*` and `*.tar`, with the
  same exact patterns in the git `info/exclude`.

## 0.11.0

Review fixes:

- The API no longer blocks during config checks, git or file operations (all blocking calls run in
  `spawn_blocking`).
- A symlink inside the configuration folder no longer gives access to `.storage` and other
  excluded paths.
- Saving keeps the text that was sent, so typing during a save cannot be lost.
- Closing a tab left of the active one no longer switches to a foreign file.
- Dot files (`.HA_VERSION`, `.cloud`, …) stay out of the history; an existing repository is cleaned
  on start.
- Only changed paths are committed, so Home Assistant writes to other files do not end up in
  Facilis commits.
- If a file changed on disk while its tab was open, saving returns 409 and asks before overwriting.
- YAML is parsed as Home Assistant parses it: duplicate keys and multi-document files are accepted,
  structural errors are caught.
- Request body limit raised to 16 MB, with a translated 413 error.
- File permissions are preserved on save (`secrets.yaml` stays `600` itself).

## 0.10.7

- The diff button and the commit messages in the history dialog are translated.

## 0.10.6

- Saving with no changes does nothing instead of reporting "nothing to save".
- Sidebar entry label: `Facilis Editor`.

## 0.10.5

- **Save** is the primary button only while the active tab has unsaved changes.

## 0.10.4

- The History button left the toolbar: history opens by clicking the saved/modified badge in the
  status bar.

## 0.10.3

- The diff button in the history dialog toggles the diff view.

## 0.10.2

- History dialog: custom scrollbar for the body, as in the editor.

## 0.10.1

- History dialog: header, scrollable body and footer as separate blocks, fixed height.

## 0.10.0

- Bottom toolbar: config status on the right, click to re-check; **Reload** (`reload_all`) and
  **Restart** (`restart`) only when the check passed and all edits are saved.
  New endpoint `POST /api/apply {mode: reload|restart}`.

## 0.9.3

- Refresh: if a tab with unsaved edits changed on disk, ask whether to reload and lose the edits.

## 0.9.2

- Refresh reloads open clean tabs, leaves tabs with unsaved edits alone and closes tabs whose files
  disappeared.

## 0.9.1

- Re-check the configuration by clicking the status badge; the separate toolbar button is gone.

## 0.9.0

- Custom document scrolling: vertical and horizontal, drag, wheel and keyboard, with padding added
  so text does not run under the scrollbar.

## 0.8.3

- A file created in the root appears in the tree immediately.

## 0.8.2

- New file and new folder icons in the tree header.

## 0.8.1

- Refresh as an icon in the tree header; new file and folder moved into the tree; Settings as a
  gear icon.

## 0.8.0

- Smart config check: the result is tied to the configuration revision and marked stale once the
  configuration changes; a series of saves triggers one check (800 ms debounce); a check runs when
  the panel opens; edits under `www/` and `themes/` do not trigger it.

## 0.7.1

- Refresh reloads the root and every expanded folder, and updates the entity list.

## 0.7.0

- Tabs that do not fit move into a `▾ N` menu instead of scrolling horizontally.
- The button row moved above the tabs; the file tree collapses with `«` and returns with `»`.

## 0.6.1

- Long names are truncated with a tooltip; row actions appear over the row edge, so the tree does
  not jump.

## 0.6.0

- Entity suggestion list: custom scrollbar, width follows the longest entry, horizontal scroll only
  when needed.

## 0.5.2

- Closing a tab clears the selection in the tree.

## 0.5.1

- Saving after undoing all edits: nothing to save when the file did not change on disk, otherwise
  the editor text is saved.
- In-app dialogs instead of `alert`/`confirm`/`prompt`.
- Entity autocompletion opens from the first character.

## 0.5.0

- Saving a file whose edits were all undone no longer rewrites it or creates a commit.

## 0.4.1

- Tree alignment: folder arrows back before the icon, empty slot for files.

## 0.4.0

- Tree without the chevron before folder icons.
- Python files: icon, highlighting, folding, four-space indent, editing and saving.

## 0.3.0

- Tree icons for folders, YAML, JSON and other files.
- Automatic config check after a save, with a clickable status label and an error popup.
- Undo/redo (also in the Russian keyboard layout).
- Entity autocompletion by substring (`/api/states`).
- Indent guides: lines, rainbow or off. Theme "follow the app". Last open tabs restored.

## 0.2.0

- YAML/JSON indentation: Tab and Shift+Tab, auto-indent after `key:` and `-`.
- Code folding in the gutter; editing visible lines keeps hidden ones.
- Line numbers.
- Invalid YAML/JSON is never saved (checked in the front end and `422 syntax_error` on the server);
  an empty new file is allowed.
- The syntax error clears as soon as it is fixed.

## 0.1.0

- First version: file tree, tabs, YAML/JSON highlighting, syntax errors, Home Assistant config
  check, git history, ru/en.
