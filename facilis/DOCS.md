<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Аддон открывает панель **Facilis** в сайдбаре Home Assistant (ingress, вход через HA).

## Возможности

- Дерево `/config` (скрытые и служебные файлы, базы и логи не показываются), вкладки, Ctrl+S, Ctrl+F, Ctrl+W.
- Подсветка YAML/JSON; ошибки синтаксиса со строкой и колонкой на лету.
- Номера строк, сворачивание блоков, Tab/Shift+Tab (2 пробела), автоотступ после `key:`/`-`.
- Невалидный YAML/JSON не сохраняется; ошибка снимается сразу после исправления.
- После сохранения автоматически проверяется конфиг HA; при ошибке нажмите на «HA config: invalid ⓘ».
- Автодополнение сущностей (`entity_id`) из HA с первого символа, отмена/повтор (Ctrl+Z/Ctrl+Shift+Z), направляющие отступов (линии/радужные), тема «как в приложении», восстановление последних вкладок.
- Кнопка «Проверить конфиг HA» (`/api/config/core/check_config`).
- История версий: git-репозиторий в `/data/config.git`, каждое сохранение — коммит; diff и восстановление.
- Python-файлы (`.py`): своя иконка, подсветка, сворачивание блоков, отступ 4 пробела, редактирование и сохранение.
- Язык интерфейса: 23 локали (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh — клингонский, пасхалка) — переключатель в настройках или опция `language`.

## Опции

- `log_level` — `debug|info|warning|error`.
- `language` — `auto` или код локали (по умолчанию по языку браузера).

## Ограничения

- Правки только внутри `/config` (в контейнере `/homeassistant`); `.storage`, базы и логи недоступны.
- Бинарники и нетекстовые файлы не открываются.
- История не коммитит базы и `.storage` (исключения в `info/exclude` git-репо).

## Иконка в сайдбаре

По умолчанию в сайдбаре стоит знак Facilis — белый силуэт из `logo-mark-mono.svg`,
он красится в цвет текста сайдбара. Чтобы это работало, HA должен подключать модуль
с описанием знака:

1. Аддон сам кладёт `facilis-icons.js` в `/config/www/facilis-icons.js` при каждом старте.
2. В `configuration.yaml` добавьте модуль и перезапустите Home Assistant:

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. В настройках аддона `panel_icon` уже `facilis:mark`. Без пункта 2 префикс
   `facilis` неизвестен и иконка в сайдбаре будет пустой — тогда верните
   `panel_icon: mdi:file-document-edit` (или другую mdi-иконку).

## Лицензия

MIT. Исходники: https://github.com/VadimKryuchkov/facilis-editor
