<p align="center">
  <img src="facilis/logo.svg" alt="Facilis Editor" width="320">
</p>

<h1 align="center">Facilis Editor</h1>

<p align="center">A lightweight file editor for Home Assistant — in the sidebar, with syntax checking and version history.</p>

<p align="center">
  <a href="https://github.com/VadimKryuchkov/facilis-editor/actions/workflows/ci.yaml"><img src="https://github.com/VadimKryuchkov/facilis-editor/actions/workflows/ci.yaml/badge.svg" alt="CI"></a>
  <a href="https://github.com/VadimKryuchkov/facilis-editor/security/code-scanning"><img src="https://github.com/VadimKryuchkov/facilis-editor/actions/workflows/github-code-scanning/codeql/badge.svg" alt="CodeQL"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Home%20Assistant%20app-amd64%20%7C%20aarch64-41BDF5.svg" alt="Home Assistant app, amd64 and aarch64">
</p>

Facilis Editor is a Home Assistant app (add-on) that opens a panel in the sidebar. You edit the files of your configuration folder there, get YAML and JSON syntax errors while typing, check the configuration, reload or restart Home Assistant, and roll back any change from a built-in git history — all inside your Home Assistant login, with no Samba or SSH app needed.

![Facilis Editor, dark theme](docs/screenshots/editor-dark.png)

![Facilis Editor, light theme](docs/screenshots/editor-light.png)

## Features

- **File tree and tabs** of the configuration folder; hidden files, databases and logs stay hidden.
- **17 file types open in the editor** — `.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`, `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml` — each with **its own icon** in the tree and **syntax highlighting**.
- **YAML and JSON are validated** while typing: errors with a line and column, and an invalid file is never saved; the other types are highlighted but never blocked.
- **Indentation**: Tab/Shift+Tab in steps of 2 spaces, auto-indent after `key:` and `-`; guides drawn as lines, rainbow blocks or off.
- **Config check** after every save, with the result tied to the configuration revision: stale results are marked, a series of saves triggers one check. Click the status badge to check again. Errors and warnings name a file and a line; click one to open that file at the line.
- **Tag arguments** (same experimental setting): after `!include` the list shows the folders and YAML files of the file's folder, after `!include_dir_*` the folders, after `!secret` the key names of `secrets.yaml` — folders open in place, the argument is written relative to the file's folder.
- **Smart hints** (experimental, off by default): at the caret, the keys allowed there — Home Assistant's, zigbee2mqtt's, and those of the installed custom integrations — and the allowed values (booleans, enums, live entities, services, trigger and condition platforms). Ctrl+Space opens the list. Where the dictionary is complete, a key the schema does not know is flagged as a warning. After `icon:` the `mdi:` icon names come with a preview of the icon (the popular ones are built in, the rest are read from Home Assistant), and Ctrl+hover over any `mdi:` name shows the same preview.
- **Hover tips** (a setting in **Settings**: hold Ctrl, or show at once): over an entity, a service or a schema key it shows the live state, unit and last change, or the description from the dictionary; Ctrl+click opens the full description in a card.
- **Editing commands with keys**: delete line, duplicate line, toggle comment (YAML and Python), format document (JSON re-indented, in YAML trailing blanks trimmed) — keys in the shortcut list.
- **Reload** (`homeassistant.reload_all`) and **Restart** from the status bar — only when the check passed and there are no unsaved changes.
- **Version history in git** — every save is a commit; click the saved/modified badge for the history, a diff of any commit and restore of an earlier version.
- **The workspace follows your Home Assistant user**: open tabs, the active tab and the caret and scroll position in every file are kept on the server (`/data/workspace.json`), so another device opens the same tabs at the same lines.
- **Entity autocompletion** from your Home Assistant, by substring of `entity_id`.
- **Ctrl+click to the source**: `!secret name` → `secrets.yaml` at that key, `!include file.yaml` → the file, `!include_dir_* folder` → the folder in the tree, `filename:` → the file.
- **Keyboard shortcuts** in three sets — VS Code (default), IntelliJ IDEA, and your own (a copy of the default list, one combination per action): `Ctrl+G` go to line, `F8`/`F2` next config check error, `Ctrl+Shift+P` the shortcut list; keys are read by physical code, so they work in any layout.
- **Undo/redo** (Ctrl+Z / Ctrl+Shift+Z, works in the Russian keyboard layout), **find** in the file (Ctrl+F), **refresh** that reloads open clean tabs and asks before dropping unsaved edits.
- **Python files** (`.py`): highlighting, folding, 4-space indent, editing and saving.
- **Themes**: dark, light or follow the app; font size 12–20 px; the last open tabs come back after a reload.
- **23 interface languages** (see [Translations](#translations)).
- **Own AppArmor profile** (security rating 8/8), ingress login through Home Assistant, no host network, no privileged mode.
- **One static binary** (Rust, musl) for amd64 and aarch64; the sidebar entry can show the Facilis mark.

## Installation

Requires **Home Assistant 2026.12 or newer** (`homeassistant: 2026.12.0` in the app config, so the Supervisor will not install it on an older Core). On older versions (2025.8 and above) the editor still runs, but the live trigger and condition platform lists come back empty, so the hints are limited to the built-in dictionary — the full smart hints need 2026.12.

### Quick install

[![Open your Home Assistant instance and show the add-on repository dialog with a specific repository URL pre-filled.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FVadimKryuchkov%2Ffacilis-editor)

Click the button, then install **Facilis Editor** from the app store and start it.

### Manual

1. In Home Assistant open **Settings → Apps → App store**, click the three dots in the top right and choose **Repositories**.
2. Add `https://github.com/VadimKryuchkov/facilis-editor` and install **Facilis Editor**.
3. Start the app. **Show in sidebar** is on by default.

To make the sidebar entry use the Facilis mark, add one line to `configuration.yaml` and restart Home Assistant:

```yaml
frontend:
  extra_module_url:
    - /local/facilis-icons.js
```

The app copies the icon module to `/config/www/facilis-icons.js` on every start. Without it the sidebar entry has no icon; set `panel_icon: mdi:file-document-edit` if you prefer to skip this step.

## Configuration

Two options on the **Configuration** tab: `log_level` (`debug`, `info`, `warning`, `error`) and `language` (`auto` or any locale code). Full documentation: [English](facilis/DOCS.md) · [Русский](docs/DOCS.ru.md) · [Deutsch](docs/DOCS.de.md) · [Nederlands](docs/DOCS.nl.md) · [Français](docs/DOCS.fr.md) · [中文](docs/DOCS.zh-Hans.md)

## Translations

The interface is translated into 23 languages, and the documentation into Russian, German, Dutch, French and Chinese. **All translations except Russian are machine translations and have not been reviewed by a native speaker** — wording may be off. Corrections are very welcome: the interface strings live in `web/i18n.<lang>.js` (one file per language, loaded for the language in use), the documentation in `facilis/DOCS.md` and `docs/DOCS.*.md`. A pull request with even one fixed string helps.

## Build from source

The server is Rust (axum + tokio); the front end is plain HTML, CSS and JavaScript compiled into the same static binary.

```bash
cargo test --locked          # Rust tests
node tools/front_test.js     # front-end tests
tools/build.sh               # facilis-amd64 and facilis-aarch64 into facilis/rootfs/usr/bin/
```

The Dockerfile in `facilis/` picks the binary for the architecture being built (`BUILD_ARCH`). To try a local build, run `tools/build.sh` first (the binaries are not kept in git), copy the `facilis/` folder into the local apps directory of Home Assistant OS (`/mnt/data/supervisor/apps/local/facilis`) and run `ha store reload && ha apps install local_facilis && ha apps start local_facilis`.

Images are built and published by the **Build image** workflow on every published release (`ghcr.io/vadimkryuchkov/facilis` for amd64 and aarch64).

## Project layout

| Path | What it is |
|---|---|
| `src/` | Rust crate: HTTP API and static files (`main.rs`), file access (`fs.rs`), YAML/JSON syntax (`syntax.rs`), git history (`git.rs`), Home Assistant API (`ha.rs`), custom integration schemas (`schema.rs`), per-user workspace (`workspace.rs`) |
| `web/` | Front end: `index.html`, `app.js`, `i18n.js` + `i18n.<lang>.js` (one file per language), `style.css`, one autocompletion module per language (`ac-yaml.js`) and the generated dictionaries `ha-schema.js` (Home Assistant keys from the JSON Schema, MIT) and `app-schemas.js` (zigbee2mqtt) — embedded into the binary |
| `facilis/` | The Home Assistant app: `config.yaml`, `Dockerfile`, `rootfs/` (s6 services, binaries, icon module), `apparmor.txt`, translations, `DOCS.md`, `CHANGELOG.md`, icons and logo |
| `docs/` | Translated documentation (`DOCS.*.md`), screenshots, the working plan (`PLAN-smart-hints.md`) and [developer notes](docs/DEVELOPING.md): architecture, HTTP API, where every hint comes from |
| `tools/` | `build.sh` (both architectures), `front_test.js`, `ha_schema.py` and `app_schemas.py` (regenerate the dictionaries), icon and logo generators |
| `.github/workflows/ci.yaml` | CI: hadolint, yamllint, ShellCheck, tests, builds for amd64 and aarch64 |
| `.github/workflows/build.yaml` | On a release: builds the binary per architecture and publishes `ghcr.io/vadimkryuchkov/facilis` (amd64, aarch64, multi-arch manifest) |

## Limitations

- Only files inside the configuration folder are editable; `.storage`, databases and logs are refused.
- Only the 17 text types listed above are opened (and highlighted with their own icon); syntax checking exists for YAML and JSON only — the rest are highlighted but never rejected on save.
- Version history lives in the app's data folder (`/data/config.git`). Uninstalling the app deletes it.
- The configuration check covers what `check_config` reports; a valid check does not guarantee the configuration does what you meant.
- Hints for `extra_module_url` (and the other path-list keys) list only files directly in `www/` — a module in a `www/` subfolder is not offered; the list is read once per panel session, so new files in `www/` appear after a reload.

## Help

- Issues and feature requests: [GitHub Issues](https://github.com/VadimKryuchkov/facilis-editor/issues)
- Mail: [vadim@levia.team](mailto:vadim@levia.team)
- When reporting a problem, attach the app log (Settings → Apps → Facilis Editor → Log) with `log_level: debug`.

## License

[MIT](facilis/LICENSE). Not affiliated with or maintained by the Home Assistant project.
