<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

A lightweight file editor for Home Assistant. It opens a panel in the sidebar where you edit the files of your configuration folder, get YAML/JSON syntax errors as you type, check the configuration, reload or restart Home Assistant and roll back any change from a built-in git history — all inside the Home Assistant login, with no Samba or SSH app needed.

![Facilis Editor](https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/docs/screenshots/editor-dark.png)

Documentation: [English](DOCS.md) · [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

- File tree, tabs, find (Ctrl+F), line numbers, folding, indent guides, entity autocompletion.
- Config check after every save, with clickable errors and warnings; Reload / Restart only when the check is valid and all edits are saved.
- Smart hints (experimental): allowed keys and values at the caret, Ctrl+Space, unknown-key warnings where the dictionary is complete.
- Version history in git, diff and restore per file.
- 23 interface languages, own AppArmor profile (security rating 8/8), no host network and no privileged mode.

The panel icon in the sidebar needs one line in `configuration.yaml` — see [Panel icon in the sidebar](DOCS.md#panel-icon-in-the-sidebar).
