# Facilis Editor — редактор файлов HA на Rust

Аддон Home Assistant с панелью в сайдбаре: дерево `/config`, вкладки, подсветка YAML/JSON с ошибками синтаксиса на лету, проверка конфига HA, история версий через git.

**Статус:** черновик — спека и дизайн ждут утверждения Вадимом, код не начат.

## Карта проекта

| Путь | Что это |
|---|---|
| `.specify/memory/constitution.md` | Принципы проекта (5 правил + границы) |
| `.specify/specs/001-facilis-editor/spec.md` | Спецификация: сценарии, FR, критерии успеха |
| `.specify/specs/001-facilis-editor/design.md` | Дизайн: подходы, API, структура, риски |
| `.specify/specs/001-facilis-editor/research.md` | Живые проверки HA/sandbox (пути, порты, объёмы) |
| `.specify/specs/001-facilis-editor/plan.md` | План реализации по фазам Ф0–Ф7 |
| `facilis/` | (будет) папка аддона: config.yaml, Dockerfile, run.sh, бинарник |
| `src/` | (будет) Rust-крейт: main, fs, syntax, git, ha |
| `web/` | (будет) фронт: index.html, app.js, style.css — вшиваются в бинарник |
| `tests/` | (будет) тесты на tempdir |

## Ключевые факты (проверено 26.12.2026)

- В контейнере аддона конфиг HA лежит в **`/homeassistant`**, не в `/config`.
- HA Core 2026.12.4, Supervisor 2026.12.4, amd64; `/config` = 758 МБ, из них 723 МБ — база (исключается из git).
- Проверка конфига: `POST http://supervisor/core/api/config/core/check_config` → `{"result":"valid",...}`.
- Сборка: `cargo` в CT 116 (`sandbox`), Docker-образ — на ноуте (Docker Desktop); в `local_apps` кладётся собранный бинарник.
- Локальные аддоны HA: `/mnt/data/supervisor/apps/local` в госте HAOS (Samba-шара `local_apps`).
