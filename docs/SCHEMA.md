# How the dictionaries and the icon data are made

Facilis Editor does not validate YAML: it offers hints. Every hint comes from one of four
sources, each with its own build step or runtime reader. This page is the procedure to
follow when one of them has to be refreshed, extended or replaced.

Nothing here is downloaded at runtime. The only things the app asks Home Assistant for are
live entities and services (and, for the icon previews, Home Assistant's static files — see
below); the dictionaries themselves travel inside the binary.

## 1. Home Assistant keys — `web/ha-schema.js`

Source: the configuration JSON Schema of the VS Code extension
(`vscode-home-assistant`, MIT), published at
`git.sr.ht/~johnhamelink/hass-json-schema/blob/main/json-schemas/configuration.json`.

```bash
python3 tools/ha_schema.py                 # download, regenerate web/ha-schema.js
python3 tools/ha_schema.py schema.json     # or use a local copy
```

What the generator keeps, and why the schema has to be read as loosely as it is:

- **`root`, `automation`, `script`, `actions`** — key lists of the top level and of the
  three blocks whose shape the schema describes best.
- **`triggers`, `conditions`, `triggerCommon`, `conditionCommon`, `triggerTypes`,
  `conditionTypes`** — collected from every definition whose `properties.trigger` /
  `properties.condition` is a `const`: that is how a trigger/condition platform declares
  itself. `*Common` is the union across platforms (keys that are valid everywhere),
  `*Types` the list of platforms.
- **`kinds`** — the value kind per key (`string`, `number`, `bool`, `enum`, `entity`,
  `const`, `array`, `object`). This is what decides which value list a key gets, so the
  classification is the delicate part: a `$ref` to `Entities` is `entity`, an `anyOf` of a
  number and an entity is `number` (the numeric threshold wins), a string with an
  entity-shaped `pattern` is `entity`, and a plain `string` with any other pattern stays
  `string`.
- **`enums`** — allowed values (`mode`, `max_exceeded` and anything else the schema gives a
  literal `enum` for).
- **`descs` / `descsFull`** — one line of the schema description (URLs stripped, cut at 140
  chars) and, for the 28 descriptions that get cut, the whole text for the card that opens
  on Ctrl+click.
- **`tags`** — the YAML tags a key's value accepts. `!include_dir_*` come from the schema
  `pattern`s (`^!include_dir_...`); `!include` is added wherever `!include_dir_*` is, and
  `!secret` is added to the scalar slots — the schema never mentions `!secret`, so that part
  is by hand. 165 keys have tags, 54 of them `!secret`.
- **`tree`** — key trees per integration path (`mqtt.sensor`, `input_boolean.*`, …), four
  levels deep, capped at 80 keys per node. A map whose entries are user-named
  (`input_boolean: <name>: {...}`) is stored under `.*`.
- **`lists`** — keys whose value is a list, so Enter can add the `- ` item. Mostly derived
  from `kinds == "array"`, plus a hand-written set: `extra_module_url`,
  `extra_js_url_es5`, `trusted_proxies`, `trusted_networks`, `allowlist_external_dirs/urls`,
  `cors_allowed_origins`, `extra_html_url(_es5)`. `frontend` is absent from the schema
  entirely, so those keys come from the installed HA `CONFIG_SCHEMA`.

**Known holes** (kept on purpose, not bugs to chase): the schema has no `frontend` block, so
keys like `themes`, `extra_module_url` and the whole `frontend:` section are only known
where the hand-written lists add them; keys such as `url`, `password`, `token`, `api_key`,
`host`, `Authorization`, `X-Auth-Token` are not in `kinds`, so a value position for them
gets no hint (`!secret` still works — it does not depend on `kinds`).

Regenerate after a schema change and commit the result: the output is deterministic.

## 2. Other applications — `web/app-schemas.js`

`tools/app_schemas.py` builds one table per application recognised by its file path. Today
there is one source, zigbee2mqtt (`lib/util/settings.schema.json` from its repository):

```bash
python3 tools/app_schemas.py                       # download, regenerate web/app-schemas.js
python3 tools/app_schemas.py zigbee2mqtt.json      # or a local copy
```

Each entry: `name`, `match` (regexp on the file path), `root`, `tree`, `closed`, `extra`,
`kinds`, `enums`, `descs`. `closed` is the list of paths whose schema lists *every* allowed
key (no `patternProperties`, no `additionalProperties`) — only there an unknown key is
reported as a warning; everywhere else an unknown key is simply not hinted. `extra` holds
keys the project writes itself and its schema never had (zigbee2mqtt writes `version`).

To add another application, add a `SOURCES` entry (name, match regexp, URL, optional
`extra`) and regenerate.

## 3. Custom integrations — `src/schema.rs`, read at runtime

A third-party integration in `custom_components/<domain>/` has no JSON Schema: its keys are
a Python voluptuous schema. `src/schema.rs` reads it from disk on every request
(`/api/custom-schemas`), in this order:

1. `custom_components/<domain>/config/schema.py`, else `<domain>/__init__.py`;
2. constants from `config/const.py` — a `KEY = "literal"` map that resolves `CONF_*` names;
3. the `DOMAIN: vol.Schema({...})` block: keys, nested blocks, one-line descriptions from
   the comment above a key, value kinds from the voluptuous expression (`Coerce(bool)` →
   `bool`, `ensure_list` → `array`, `Coerce(int|float)` → `number`, else `string`);
4. `allows_extra`: a schema that says `ALLOW_EXTRA`, `schema_with_slug_keys` or is built
   with `vol.Any` cannot call an unknown key a typo, so warnings are off for that domain.

This is a reader of a convention, not a parser of Python: a schema that builds its keys
dynamically (loops, `dict(**)`, helpers) will yield fewer keys, never wrong ones.

## 4. Icons — `web/mdi-icons.js`, `web/mdi-popular.js`, HA's `static/mdi`

Two files are built in, one is read from Home Assistant:

| Piece | What | Size | When |
|---|---|---|---|
| `web/mdi-icons.js` | 7 447 `mdi:` names, one space-joined string, `split(" ")` | ~120 KB raw | lazily, on the first `icon:` |
| `web/mdi-popular.js` | 232 popular icons with their SVG path (`window.MDI_POPULAR`) | ~70 KB raw | lazily, on the first `mdi:` preview |
| HA `static/mdi/*.json` | the rest of the paths, 52 chunks, MDI 7.4.47 | ~54 KB per chunk | on demand, cached per chunk |

```bash
npm i @mdi/js
node tools/mdi_icons.js node_modules/@mdi/js/mdi.js   # rewrites both web/mdi-*.js
```

`tools/mdi_icons.js` reads the `@mdi/js` package (camel-case `mdiX` exports), turns every
name into kebab-case (`mdiAbTesting` → `ab-testing`), sorts, and writes the two files. The
popular list is a hand-written set of names in the same script — an icon whose name is not
in `@mdi/js` is skipped, so the list must be checked against the generated file.

How the preview is resolved at runtime (`iconPath` in `web/app.js`):

1. `window.MDI_POPULAR[name]` — no network, drawn at once;
2. otherwise the name is looked up in Home Assistant's own index
   `static/mdi/iconMetadata.json` (`parts: [{start, file}]`, 52 entries, sorted by name):
   the last part whose `start` is `<= name` holds the chunk, `static/mdi/<file>.json` is
   `{name: path}`. One request per chunk, cached in `iconChunks`; names that asked before
   the index arrived wait in `iconWaiting` and are answered when it comes. A failed request
   caches `null` for that name — the row simply has no picture, the name still inserts.
3. The URL is built from `location.origin` (`haStatic`), **not** relative: the panel lives
   under the ingress prefix, so a relative `static/mdi/...` would hit the editor's own
   server and 404.

Nothing is fetched on a plain hover. `iconPath` is called from two places only: the `icon:`
suggestion rows (each row gets an `<svg viewBox="0 0 24 24"><path d="…"/></svg>`) and the
Ctrl+hover tip (`hoverInfo` returns `{span, main, icon}`, `refHoverAt` draws a `.tip-row`
with the SVG; when the path arrives later, `lastHover` re-runs `refHoverAt` so the tip
redraws itself).

**Limits to know**: HA's MDI set has more names than `@mdi/js` (14 896 vs 7 447), so a name
that exists only in HA is neither suggested nor previewed from our list — the names list is
ours, the paths are HA's. If HA renames `static/mdi/iconMetadata.json` or its chunks, the
previews of the non-popular icons disappear silently; names and insertion keep working. The
popular list has no description or category — it is a hand-picked set, not a ranking.

## Where the pieces live

| File | Role |
|---|---|
| `tools/ha_schema.py` | HA dictionary → `web/ha-schema.js` |
| `tools/app_schemas.py` | other apps' dictionaries → `web/app-schemas.js` |
| `src/schema.rs` | custom integrations, read at runtime |
| `tools/mdi_icons.js` | MDI names and popular paths → `web/mdi-icons.js`, `web/mdi-popular.js` |
| `tools/icons.py` | the Facilis mark for the sidebar → `facilis/rootfs/usr/share/facilis/facilis-icons.js` |
| `web/ac-yaml.js` | turns the dictionaries into the suggestion list |
| `docs/DEVELOPING.md` | the rest of the app: API, request path, hover tips, tests |
