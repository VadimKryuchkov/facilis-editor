<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Знак и логотип — свои, SVG: `logo.svg` (знак + надпись), `logo-mark.svg` (знак в три цвета), `logo-mark-mono.svg` (силуэт, `currentColor` — для иконки в сайдбаре HA). PNG `icon.png` (128×128) и `logo.png` (250×100) для магазина собираются из них: `python3 tools/icons.py --html /tmp/icons.html` (открыть в браузере, сохранить обе картинки).

Лёгкий редактор файлов Home Assistant: дерево `/config`, вкладки, подсветка YAML/JSON с ошибками синтаксиса на лету, проверка конфига HA, история версий через git.

Без Node и Python: Rust-бэкенд (axum) и встроенный фронт на HTML/CSS/JS.
