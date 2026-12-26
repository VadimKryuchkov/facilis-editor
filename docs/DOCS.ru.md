<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Лёгкий редактор файлов для Home Assistant. Открывает панель **Facilis** в сайдбаре Home Assistant (ingress, вход через Home Assistant): здесь можно править файлы конфигурации, проверять конфиг и держать историю версий — без выхода из браузера и без Samba или SSH-аддона.

Другие языки: [English](https://github.com/VadimKryuchkov/facilis-editor/blob/master/facilis/DOCS.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

## Возможности

- Дерево каталога конфигурации (скрытые файлы, базы и логи не показываются), вкладки, Ctrl+S, Ctrl+F, Ctrl+W.
- Подсветка YAML и JSON; ошибки синтаксиса со строкой и колонкой видны прямо при вводе.
- Номера строк, сворачивание блоков, Tab/Shift+Tab (2 пробела), автоотступ после `key:` и `-`.
- Невалидный YAML или JSON не сохраняется; ошибка исчезает сразу после исправления.
- После сохранения конфиг Home Assistant проверяется автоматически; нажмите **конфиг HA: invalid**, чтобы увидеть ошибки, и бейдж — чтобы проверить снова.
- Автодополнение сущностей (`entity_id`) из вашего Home Assistant, отмена/повтор (Ctrl+Z / Ctrl+Shift+Z), направляющие отступов, тема «как в приложении», восстановление последних открытых вкладок.
- История версий: git-репозиторий в `/data/config.git`, каждое сохранение — коммит. Нажмите бейдж «сохранено»/«изменено» в строке состояния, чтобы увидеть историю, diff и вернуть прежнюю версию.
- Применение конфигурации: **Перезагрузка** (`homeassistant.reload_all`) или **Перезапуск** — только когда проверка конфига прошла и нет несохранённых правок.
- Python-файлы (`.py`): иконка, подсветка, сворачивание, отступ 4 пробела, редактирование и сохранение.
- Язык интерфейса: 23 локали (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh) — переключатель в настройках или опция `language`.

## Установка

1. Установите **Facilis Editor** из магазина приложений (или из своего репозитория, если используете локальную копию).
2. Запустите приложение. **Показать в сайдбаре** включено по умолчанию, поэтому панель **Facilis Editor** появится в сайдбаре.
3. Если у пункта в сайдбаре пустая иконка, смотрите раздел [Иконка панели в сайдбаре](#иконка-панели-в-сайдбаре): модуль иконки нужно один раз подключить в `configuration.yaml`.

Больше приложению ничего не нужно: вход даёт `ingress`, каталог конфигурации подключён на чтение и запись.

## Настройка

У приложения две опции, они задаются на вкладке **Configuration** приложения. Пример блока `options`:

```yaml
log_level: info
language: auto
```

### Опция `log_level`

Насколько подробно Facilis пишет в лог Supervisor (`debug`, `info`, `warning` или `error`). По умолчанию `info`. Присылайте `debug`, когда сообщаете о проблеме.

### Опция `language`

Язык интерфейса панели. `auto` — по языку браузера. Любой поддерживаемый код локали задаёт язык принудительно:

```yaml
language: de
```

Допустимые значения: `auto`, `ru`, `en`, `de`, `nl`, `fr`, `es`, `it`, `pl`, `pt`, `pt-BR`, `sv`, `cs`, `da`, `nb`, `ro`, `uk`, `hu`, `fi`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `tlh`. `tlh` (клингонский) — пасхалка, перевод сочинённый. Язык выбирается и в **Настройках** панели, и выбор в панели действует, пока вы не поменяете его там.

## Иконка панели в сайдбаре

По умолчанию в сайдбаре стоит знак Facilis — силуэт из `logo-mark-mono.svg`, который красится в цвет текста сайдбара. Для этого нужна одна правка в Home Assistant: такого знака нет среди иконок, которые Home Assistant поставляет с собой.

1. Приложение само кладёт модуль иконки в `/config/www/facilis-icons.js` при каждом старте.
2. Добавьте модуль в `configuration.yaml` и перезапустите Home Assistant:

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. `panel_icon` у приложения уже `facilis:mark`. Без шага 2 префикс `facilis` неизвестен и у пункта в сайдбаре не будет иконки; тогда в настройках приложения верните `panel_icon: mdi:file-document-edit` (или другую иконку Material Design Icons).

## Права и зачем они нужны

- **Каталог конфигурации, чтение и запись** (`map: homeassistant_config`): именно его правит редактор. Правки ограничены им; служебные файлы, `.storage`, базы и логи сервер отклоняет.
- **API Home Assistant** (`homeassistant_api`): только для вызова `config/core/check_config` и сервисов `homeassistant.reload_all` / `homeassistant.restart`. Токен Supervisor использует серверная часть приложения и в браузер не отдаёт.
- **Ingress**: приложение слушает порт 8099 и принимает только соединения, пришедшие через Supervisor (ingress). Своего логина у него нет.
- **Нет** `host_network`, **нет** привилегированного режима, **нет** полного доступа к диску. Приложение работает под своим профилем AppArmor; рейтинг безопасности **8/8**.

## Ограничения

- Редактируются только файлы внутри каталога конфигурации (в контейнере `/homeassistant`); `.storage`, базы и логи недоступны.
- Открываются только текстовые файлы: `yaml`, `yml`, `json`, `txt`, `md`, `py`, `sh`, `conf`, `cfg`, `ini`, `env`, `toml`, `csv`, `html`, `css`, `js`, `xml`; ограничение размера — 16 МБ. Бинарники и файлы не в UTF-8 отклоняются.
- История версий не отслеживает базы, `.storage`, логи, `www/community`, `deps`, `tts`, `image`, `__pycache__` и архивы (см. `info/exclude` git-репозитория).
- История хранится в каталоге данных приложения (`/data/config.git`). Удаление приложения или его данных удаляет историю. Сделайте резервную копию, если она нужна.
- Python-файлы редактируются и проверяются на синтаксис, но автодополнения для Python нет.
- Проверка конфигурации показывает то, что сообщает `check_config`; пройденная проверка не гарантирует, что конфигурация делает именно то, что вы задумали.

## Помощь и поддержка

- Проблемы и пожелания: https://github.com/VadimKryuchkov/facilis-editor/issues
- Почта: vadim@levia.team
- Сообщая о проблеме, приложите лог Supervisor от приложения (Настройки → Приложения → Facilis Editor → Журнал) с `log_level: debug`.
- Приложение не сопровождается проектом Home Assistant.

## Лицензия

MIT. Исходники: https://github.com/VadimKryuchkov/facilis-editor
