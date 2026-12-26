# Changelog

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
