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
5. **Extras**: template editor with live preview (`POST /api/template` works: `{{ 1 + 2 }}`
   → `3`), folder picker over `/api/tree`, image preview, icon picker (MDI: `@mdi/js`
   2.8 MB — decide between embedding and lazy loading).
6. **Hotkeys**: a shortcuts list (`?` or a menu entry), the core set already in the editor
   (Ctrl+S save, Ctrl+F find, Ctrl+W close tab, Ctrl+Z/Y undo/redo, Ctrl+Space hints) plus
   what is missing: go-to-line, new file, next/previous tab, jump to the config check error.

## Not possible (verified)

- Localized descriptions of schema keys — HA does not ship them.
- Validating an unsaved file as a whole — only blocks through WS `validate_config`
  (triggers/conditions/actions), and only saved configs through `check_config`.
- No official machine-readable schema of `configuration.yaml` exists: validation is Python
  (Probatio since Core 2026.9), exposed only through the API.

## How data is produced and loaded

- `tools/ha_schema.py` runs **by hand / in CI, never at runtime**: it downloads the HA
  configuration JSON schema and writes `web/ha-schema.js` (keys, enum values, descriptions,
  and from phase 1 `kind`). Committed to the repository.
- `web/ha-schema.js` and `web/ac-yaml.js` are embedded into the Rust binary at build time
  (`rust-embed` over `web/`). At page load the browser just executes them as scripts —
  no parsing of the schema happens on each editor start.
- Live data (entities, services, platforms) comes from the HA API on demand and is cached
  for the session; the YAML document itself is not parsed for hints — the context is
  computed from the text around the caret.
