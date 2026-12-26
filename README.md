# Facilis Editor — редактор файлов HA на Rust

Аддон Home Assistant с панелью в сайдбаре: дерево `/config`, вкладки, подсветка YAML/JSON с ошибками синтаксиса на лету, проверка конфига HA, история версий через git.

**Статус:** v0.12.2 работает — аддон установлен в HA (`local_facilis`, VM 100), панель «Facilis Editor» в сайдбаре, рейтинг безопасности 8/8. Спека утверждена 26.12.2026. Репозиторий: https://github.com/VadimKryuchkov/facilis-editor (ветка `master`, default). CI — `.github/workflows/ci.yaml`: hadolint, yamllint, ShellCheck, `node tools/front_test.js`, `cargo test --locked`, сборка на amd64 и aarch64; публикации образа в ghcr пока нет.

## Что уже есть

- Rust-бэкенд (axum + tokio) и фронт на HTML/CSS/JS вшиты в один статический бинарник (musl, 3.3 МБ).
- Дерево `/config` (`/homeassistant`), вкладки, подсветка YAML/JSON, ошибки синтаксиса на лету (`{line, column, code, message}`), Ctrl+S/Ctrl+F/Ctrl+W.
- Проверка конфига HA после сохранения (клик по бейджу — перепроверить), блок «Перезапуск» (reload_all / restart), история версий в git (`/data/config.git`) по клику на «сохранено/изменено», diff, восстановление, настройки (тема, размер шрифта, язык — 23 локали).
- Своя прокрутка документа и окна истории, вкладки с overflow-меню, «Обновить» перечитывает открытые вкладки, переводы 23 локалей, автодополнение сущностей, направляющие отступов, сворачивание блоков, Python-файлы.
- Аддон: `ghcr.io/home-assistant/base:3.24` + git, S6-сервис, `apparmor.txt` (8/8), `translations/` en/ru/de/nl/fr/zh-Hans.

## Сборка и установка

```bash
# в CT 116 (rustup + cc + git) или где есть cargo:
cd /opt/facilis && /path/to/repo/tools/build.sh     # → facilis/rootfs/usr/bin/facilis-{amd64,aarch64}
# папка facilis/ копируется в /mnt/data/supervisor/apps/local/facilis внутри HAOS
ha apps install local_facilis && ha apps start local_facilis
# панель в сайдбаре: ingress_panel=true через supervisor/api /addons/local_facilis/options
```


## Карта проекта

| Путь | Что это |
|---|---|
| `.specify/memory/constitution.md` | Принципы проекта (5 правил + границы) |
| `.specify/specs/001-facilis-editor/spec.md` | Спецификация: сценарии, FR, критерии успеха |
| `.specify/specs/001-facilis-editor/design.md` | Дизайн: подходы, API, структура, риски |
| `.specify/specs/001-facilis-editor/research.md` | Живые проверки HA/sandbox (пути, порты, объёмы) |
| `.specify/specs/001-facilis-editor/plan.md` | План реализации по фазам Ф0–Ф7 |
| `.specify/specs/001-facilis-editor/review-2026-12-26.md` | Ревью кода и архитектуры: находки, живые проверки, вердикт |
| `docs/` | переводы документации аддона: DOCS.ru/de/nl/fr/zh-Hans.md (английский — `facilis/DOCS.md`) |
| `facilis/` | папка аддона: config.yaml, Dockerfile, rootfs/ (s6, бинарник), apparmor.txt, переводы, DOCS/CHANGELOG/LICENSE, иконки |
| `src/` | Rust-крейт: main (axum, API, статика), fs, syntax, git, ha |
| `web/` | фронт: index.html, app.js, i18n.js, style.css — вшиваются в бинарник |
| `.github/workflows/ci.yaml` | CI: hadolint, yamllint, ShellCheck, тесты фронта и Rust, сборка на amd64 и aarch64 |
| `tools/build.sh` | сборка бинарников (`facilis-amd64`, `facilis-aarch64`) и укладка в `facilis/rootfs/usr/bin/` |
| `.specify/design/brandbook.md` | Брендбук: знак F-перо, логотип, палитра и контрасты, минимальные размеры, правила, история ревизий |
| `.specify/design/` | Дизайн-наработки: финальный логотип и референсы (`assets/`), генераторы и страницы всех 24 ревизий (`history/`) |

## Ключевые факты (проверено 26.12.2026)

- В контейнере аддона конфиг HA лежит в **`/homeassistant`**, не в `/config`.
- HA Core 2026.12.4, Supervisor 2026.12.4, amd64; `/config` = 758 МБ, из них 723 МБ — база (исключается из git).
- Проверка конфига: `POST http://supervisor/core/api/config/core/check_config` → `{"result":"valid",...}`.
- Сборка: `cargo` в CT 116 (`sandbox`), Docker-образ собирает Supervisor; в `local_apps` кладётся собранный бинарник (только x86-64 musl).
- Локальные аддоны HA: `/mnt/data/supervisor/apps/local` в госте HAOS (Samba-шара `local_apps`).
