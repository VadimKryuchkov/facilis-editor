<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

A lightweight file editor for Home Assistant. It opens a **Facilis** panel in the Home Assistant sidebar (ingress, signed in through Home Assistant) where you can edit the files in your configuration folder, check the configuration and keep a version history — without leaving the browser and without installing Samba or the SSH app.

Translations: [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

## Features

- File tree of the configuration folder (hidden files, databases and logs are hidden), tabs, Ctrl+S, Ctrl+F, Alt+W.
- Highlighting for every file type the editor opens: `.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`, `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml` — each with its own icon in the file tree.
- Syntax errors with line and column are shown as you type for YAML and JSON (the two types the editor validates); the other types are highlighted but never rejected on save.
- Line numbers, code folding, Tab/Shift+Tab (2 spaces), auto-indent after `key:` and `-`.
- Invalid YAML or JSON is never saved; the error clears as soon as it is fixed.
- After a save the Home Assistant configuration is checked automatically; click **HA config: invalid** to see the errors, click the badge to check again.
- Smart hints (an experimental setting in **Settings**): after `!include` the list shows the folders and YAML files of the file's folder, after `!include_dir_*` the folders, after `!secret` the key names of `secrets.yaml`; after `icon:` the `mdi:` icon names, each with a preview of the icon (and Ctrl+hover over any `mdi:` name shows the same preview) (the popular ones are built in, the rest are read from Home Assistant); at the caret the editor offers the keys allowed there — Home Assistant's own, zigbee2mqtt's, and those of installed custom integrations — and the allowed values for booleans, enums and live entities; services and trigger/condition platforms come from your running Home Assistant. Ctrl+Space opens the list. Where the dictionary is complete (zigbee2mqtt, custom integrations) a key the schema does not know is shown as a warning.
- Entity (`entity_id`) autocompletion from your Home Assistant, undo/redo (Ctrl+Z / Ctrl+Shift+Z), indent guides, theme that follows the app, the last open tabs are restored.
- The workspace follows your Home Assistant user: the open tabs, the active tab and where the caret and the scroll position were in each file are kept on the server (`/data/workspace.json`), so opening the panel on another device brings the same tabs back at the same lines.
- Version history: a git repository in `/data/config.git`, every save is a commit. Click the "saved"/"modified" badge in the status bar to see the history, a diff, and to restore an earlier version.
- Apply the configuration: **Reload** (`homeassistant.reload_all`) or **Restart** — only when the configuration check passed and there are no unsaved changes.
- Keyboard shortcuts with three sets: **VS Code** (default), **IntelliJ IDEA** and your own (a copy of the default list, one combination per action). `Ctrl+G` goes to a line, `F8`/`F2` jumps to the next config check error, `Ctrl+Shift+P` (or `?`) shows the list.
- Hover tips (a setting in **Settings**: hold Ctrl, or show at once): over an entity, a service or a schema key it shows the live state, unit and last change, or the description from the dictionary; Ctrl+click opens the full description in a card.
- Ctrl+click to the source: `!secret name` opens `secrets.yaml` at that key, `!include file.yaml` opens the file, `!include_dir_* folder` opens the folder in the tree, `filename:` opens the file. Where the reference is missing the tip says so; plain hover (or Ctrl+hover) shows whether the file or key exists, its size and modification time.
- Editing commands with keys: delete line, duplicate line, toggle comment (YAML and Python) and format document (JSON re-indented, in YAML trailing blanks trimmed) — keys in the shortcut list.
- Python files (`.py`): icon, highlighting, folding, 4-space indent, editing and saving — the same 4-space Tab applies to `.sh` and `.js`.
- Interface language: 23 locales (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh) — a selector in Settings or the `language` app option.

## Installation

1. Install **Facilis Editor** from the app store (or, with a local copy, from your own repository).
2. Start the app. **Show in sidebar** is on by default, so the **Facilis Editor** panel appears in the sidebar.
3. If the sidebar entry shows an empty icon, see [Panel icon in the sidebar](#panel-icon-in-the-sidebar) — the app icon module has to be added to `configuration.yaml` once.

The app needs nothing else: `ingress` provides the login, and the configuration folder is mapped read-write.

Requires **Home Assistant 2026.12 or newer**: the app declares `homeassistant: 2026.12.0`, so the Supervisor refuses to install or update it on an older Core. Older versions (2025.8 and above) still run the editor, but the live trigger and condition platforms come back empty there, so the hints are limited to the built-in dictionary — the full smart hints need 2026.12.

## Configuration

The app has two options, set on the **Configuration** tab of the app. Example of the `options` block:

```yaml
log_level: info
language: auto
```

### Option `log_level`

How much detail Facilis writes to the Supervisor log (`debug`, `info`, `warning` or `error`). Default `info`. Use `debug` when reporting a problem.

### Option `language`

The interface language of the panel. `auto` follows the browser language. Any supported locale code forces the language:

```yaml
language: de
```

Allowed values: `auto`, `ru`, `en`, `de`, `nl`, `fr`, `es`, `it`, `pl`, `pt`, `pt-BR`, `sv`, `cs`, `da`, `nb`, `ro`, `uk`, `hu`, `fi`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `tlh`. `tlh` (Klingon) is an Easter egg; its translation is made up. The language is selected in the panel's **Settings** as well, and the panel choice wins until you change it there.

## Panel icon in the sidebar

By default the sidebar shows the Facilis mark — a silhouette from `logo-mark-mono.svg` that takes the sidebar text colour. This needs one change in Home Assistant, because the mark is not part of the icons Home Assistant ships with:

1. The app copies its icon module to `/config/www/facilis-icons.js` on every start (it does this by itself).
2. Add the module to `configuration.yaml` and restart Home Assistant:

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. The app's `panel_icon` is already `facilis:mark`. Without step 2 the `facilis` prefix is unknown and the sidebar entry shows no icon; in that case set `panel_icon: mdi:file-document-edit` (or another Material Design Icons icon) in the app configuration.

## Permissions and why they are needed

- **Configuration folder, read-write** (`map: homeassistant_config`): that folder is what the editor edits. Edits are limited to it; service files, `.storage`, databases and logs are refused by the server.
- **Home Assistant API** (`homeassistant_api`): only to call `config/core/check_config` and the `homeassistant.reload_all` / `homeassistant.restart` services. The Supervisor token is used by the server side of the app and never sent to the browser.
- **Ingress**: the app listens on port 8099 and only accepts connections that come through the Supervisor (ingress). There is no separate login of its own.
- **No** `host_network`, **no** privileged mode, **no** full disk access. The app runs under its own AppArmor profile; security rating **8/8**.

## Limitations

- Only files inside the configuration folder are editable (in the container `/homeassistant`); `.storage`, databases and logs are not accessible.
- Only text files are opened: `yaml`, `yml`, `json`, `txt`, `md`, `py`, `sh`, `conf`, `cfg`, `ini`, `env`, `toml`, `csv`, `html`, `css`, `js`, `xml` — the same 17 types that get icons and highlighting; the size limit is 16 MB. Binaries and non-UTF-8 files are refused.
- Syntax checking exists for YAML and JSON only; the other types are highlighted and saved as they are.
- Version history does not track databases, `.storage`, logs, `www/community`, `deps`, `tts`, `image`, `__pycache__` and tarballs (see the git repository's `info/exclude`).
- The history is kept in the app's data folder (`/data/config.git`). Uninstalling the app, or removing its data, deletes the history. Back it up if you need it.
- Python files are edited and syntax-checked, but there is no Python autocompletion.
- Hints for `extra_module_url` (and the other path-list keys) list only the files directly in `www/`: a module kept in a subfolder of `www/` is not offered. The list is read once per panel session, so files added to `www/` later appear only after the panel is reloaded.
- The configuration check covers what `check_config` reports; a valid check does not guarantee that the configuration does what you meant.

## Help and support

- Issues and feature requests: https://github.com/VadimKryuchkov/facilis-editor/issues
- Mail: vadim@levia.team
- When reporting a problem, attach the Supervisor log of the app (Settings → Apps → Facilis Editor → Log) with `log_level: debug`.
- The app is not maintained by the Home Assistant project.

## License

MIT. Sources: https://github.com/VadimKryuchkov/facilis-editor
