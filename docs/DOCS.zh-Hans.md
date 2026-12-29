<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

一个轻量的 Home Assistant 文件编辑器。它在 Home Assistant 侧边栏打开一个 **Facilis** 面板（通过 ingress，用 Home Assistant 登录）：在这里可以编辑配置文件夹里的文件、检查配置并保留版本历史 —— 不用离开浏览器，也不需要 Samba 或 SSH 应用。

其他语言：[English](https://github.com/VadimKryuchkov/facilis-editor/blob/master/facilis/DOCS.md) · [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md)

## 功能

- 配置文件夹的文件树（隐藏文件、数据库和日志不显示）、标签页、Ctrl+S、Ctrl+F、Alt+W。
- 编辑器打开的所有类型都有高亮：`.yaml`、`.yml`、`.json`、`.txt`、`.md`、`.py`、`.sh`、`.conf`、`.cfg`、`.ini`、`.env`、`.toml`、`.csv`、`.html`、`.css`、`.js`、`.xml`，文件树中各有图标。
- 只有 YAML 和 JSON（编辑器会校验的两种类型）在输入时显示语法错误的行号和列号；其余类型会高亮，但保存时不会被拒绝。
- 行号、代码折叠、Tab/Shift+Tab（2 个空格）、在 `key:` 和 `-` 之后自动缩进。
- 无效的 YAML 或 JSON 不会保存；改好后错误立即消失。
- 保存后自动检查 Home Assistant 配置；点击 **HA config: invalid** 查看错误，点击徽标可重新检查。
- 智能提示（**设置**中的实验性选项）：光标处会列出此处允许的键——Home Assistant、zigbee2mqtt 以及已安装的自定义集成——并给出布尔字段、枚举值和实体的可选值；服务和触发/条件平台来自正在运行的 Home Assistant。Ctrl+Space 打开列表。在词典完整的地方（zigbee2mqtt、自定义集成），模式中不存在的键会显示为警告。 在 `icon:` 之后列出 `mdi:` 图标名并显示图标预览（常用图标内嵌，其余来自 Home Assistant），按住 Ctrl 悬停在任意 `mdi:` 名称上也显示同样的预览。
- 从你的 Home Assistant 补全实体（`entity_id`）、撤销/重做（Ctrl+Z / Ctrl+Shift+Z）、缩进参考线、跟随应用的主题、恢复上次打开的标签页。
- 工作区跟随你的 Home Assistant 用户：打开的标签页、当前标签页以及每个文件中的光标位置和滚动位置保存在服务器（`/data/workspace.json`），因此在另一台设备上打开面板会回到相同的标签页和行。
- 版本历史：git 仓库位于 `/data/config.git`，每次保存都是一个提交。点击状态栏中的“已保存/已修改”徽标可查看历史、diff 并恢复旧版本。
- 应用配置：**重新加载**（`homeassistant.reload_all`）或**重启** —— 只有在配置检查通过且没有未保存的修改时才可用。
- 三套快捷键：**VS Code**（默认）、**IntelliJ IDEA** 和自定义（默认列表的副本，每个操作一个组合键）。`Ctrl+G` 转到行，`F8`/`F2` 跳到下一个配置检查错误，`Ctrl+Shift+P`（或 `?`）显示列表。
- 悬停提示（**设置**中的选项：按住 Ctrl 或立即显示）：悬停在实体、服务或模式键上时显示其实时状态、单位和最后变更，或词典中的描述；Ctrl+点击以卡片打开完整描述。
- Ctrl+点击跳到来源：`!secret name` 打开 `secrets.yaml` 中该键的位置，`!include file.yaml` 打开文件，`!include_dir_* folder` 在文件树中展开文件夹，`filename:` 打开该文件。引用不存在时提示会说明；悬停（或按住 Ctrl 悬停）显示文件或键是否存在、大小和修改时间。
- 键盘编辑命令：删除行、复制行、切换注释（YAML 和 Python）以及格式化文档（JSON 重新缩进，YAML 去掉行尾空白）——按键见快捷键列表。
- Python 文件（`.py`）：图标、高亮、折叠、4 空格缩进、编辑和保存；四个空格缩进同样适用于 `.sh` 和 `.js`。
- 界面语言：23 种语言（ru、en、de、nl、fr、es、it、pl、pt、pt-BR、sv、cs、da、nb、ro、uk、hu、fi、zh-Hans、zh-Hant、ja、ko、tlh）—— 在设置中选择，或用 `language` 选项。

## 安装

1. 从应用商店安装 **Facilis Editor**（如果使用本地副本，则从你自己的仓库安装）。
2. 启动应用。**在侧边栏显示** 默认开启，因此侧边栏会出现 **Facilis Editor** 入口。
3. 如果侧边栏入口的图标是空的，请看[侧边栏图标](#侧边栏图标)：图标模块需要在 `configuration.yaml` 中配置一次。

除此之外应用不需要别的：登录由 `ingress` 提供，配置文件夹以读写方式挂载。

需要 **Home Assistant 2026.12 或更新版本**：应用声明了 `homeassistant: 2026.12.0`，因此 Supervisor 在更旧的 Core 上不会安装或更新它。在更早的版本（2025.8 及以上）上编辑器仍可运行，但那里的触发器和条件平台实时列表返回为空，提示只能依靠内置词典；完整的智能提示需要 2026.12。

## 配置

应用有两个选项，在应用的 **Configuration** 标签页中设置。`options` 块示例：

```yaml
log_level: info
language: auto
```

### 选项 `log_level`

Facilis 写入 Supervisor 日志的详细程度（`debug`、`info`、`warning` 或 `error`）。默认 `info`。报告问题时请用 `debug`。

### 选项 `language`

面板的界面语言。`auto` 跟随浏览器语言。任何受支持的语言代码都会强制使用该语言：

```yaml
language: zh-Hans
```

允许的值：`auto`、`ru`、`en`、`de`、`nl`、`fr`、`es`、`it`、`pl`、`pt`、`pt-BR`、`sv`、`cs`、`da`、`nb`、`ro`、`uk`、`hu`、`fi`、`zh-Hans`、`zh-Hant`、`ja`、`ko`、`tlh`。`tlh`（克林贡语）是一个彩蛋，翻译是编造的。也可以在面板的**设置**里选择语言，在面板里的选择会一直生效，直到你在那里再次更改。

## 侧边栏图标

默认情况下侧边栏显示 Facilis 标志 —— 来自 `logo-mark-mono.svg` 的剪影，会取侧边栏文字的颜色。这需要在 Home Assistant 里做一处修改，因为这个标志不在 Home Assistant 自带的图标中：

1. 应用每次启动都会自己把图标模块复制到 `/config/www/facilis-icons.js`。
2. 在 `configuration.yaml` 中添加该模块并重启 Home Assistant：

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. 应用的 `panel_icon` 已经是 `facilis:mark`。如果没有第 2 步，`facilis` 前缀未知，侧边栏入口不会显示图标；此时请在应用配置里改回 `panel_icon: mdi:file-document-edit`（或其他 Material Design Icons 图标）。

## 权限及原因

- **配置文件夹，读写**（`map: homeassistant_config`）：编辑器修改的正是这个文件夹。修改仅限于此；系统文件、`.storage`、数据库和日志由服务器拒绝。
- **Home Assistant API**（`homeassistant_api`）：仅用于调用 `config/core/check_config` 以及 `homeassistant.reload_all` / `homeassistant.restart` 服务。Supervisor 令牌只在应用服务器端使用，绝不发给浏览器。
- **Ingress**：应用监听 8099 端口，只接受通过 Supervisor（ingress）的连接，没有自己的登录。
- **没有** `host_network`，**没有** 特权模式，**没有** 完全磁盘访问。应用运行在自己的 AppArmor 配置下；安全评级 **8/8**。

## 限制

- 只能编辑配置文件夹内的文件（在容器中是 `/homeassistant`）；`.storage`、数据库和日志无法访问。
- 只打开文本文件：`yaml`、`yml`、`json`、`txt`、`md`、`py`、`sh`、`conf`、`cfg`、`ini`、`env`、`toml`、`csv`、`html`、`css`、`js`、`xml`；大小限制为 16 MB。二进制文件和非 UTF-8 文件会被拒绝。
- 版本历史不跟踪数据库、`.storage`、日志、`www/community`、`deps`、`tts`、`image`、`__pycache__` 和压缩包（见 git 仓库的 `info/exclude`）。
- 历史保存在应用的数据文件夹（`/data/config.git`）。卸载应用或删除其数据会删除历史。需要时请备份。
- Python 文件可以编辑并做语法检查，但没有 Python 补全。
- `extra_module_url`（以及其他路径列表键）的提示只列出 `www/` 直接目录下的文件：放在 `www/` 子文件夹中的模块不会出现。该列表每个面板会话只读一次，因此之后加入 `www/` 的文件需要重新加载面板才会出现。
- 只有 YAML 和 JSON 做语法检查；其余类型只高亮，原样保存。
- 配置检查显示的是 `check_config` 报告的结果；检查通过并不能保证配置做的正是你想要的事。

## 帮助与支持

- 问题和建议：https://github.com/VadimKryuchkov/facilis-editor/issues
- 邮箱：vadim@levia.team
- 报告问题时，请附上应用的 Supervisor 日志（设置 → 应用 → Facilis Editor → 日志），并将 `log_level` 设为 `debug`。
- 本应用不由 Home Assistant 项目维护。

## 许可证

MIT。源码：https://github.com/VadimKryuchkov/facilis-editor
