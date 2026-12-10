---
description: "配置 Web GUI 背景、自动压缩阈值、模型费率卡、工作区工具、LaTeX 编辑与 SSH/SFTP 终端功能。"
kind: "package-reference"
---

# @reachforstar/dsh-client-ui-polish

[English](README.md) | 中文

## 概述

本包用于配置 Web GUI 背景、自动上下文压缩阈值和模型费率卡，也提供论文工作台（阅读 / 实验 / 写作 / 版本）、Git、LaTeX、Excalidraw 及 SSH/SFTP 视图，无需修改 agent loop。需要这些产品控制项的 Web profile 应挂载本包；本包内置 Excalidraw 和 xterm.js，因此会增加客户端包体积。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

需要可配置展示、工作区编辑或 SSH/SFTP 访问时，将本包挂载到 Web 浏览器 roster。

### 何时选择

本包适合需要背景定制、模型费用展示或完整 SSH/SFTP 终端的本地 Web profile。不应在 headless profile 中挂载，因为其浏览器 slot 和 host HTTP 路由依赖 Web 组合。

### 最小配置

```yaml
- id: ui-polish
  name: '@reachforstar/dsh-client-ui-polish'
```

本包没有必填组合配置字段；用户设置从 Web UI 编辑。完整的组合字段以生成的[配置目录](../../../docs/config-catalog.zh.md)为准。

-----

## 功能

Web GUI 打磨插件，浏览器半 + 小型 host 半——无需改动核心包即可获得的几项增强：

- **全局背景图片。** 插件拥有自己的 `ui-polish` settings 命名空间，将图片绘制到 body（`cover` / 固定 / 居中），并给 document 打上 `data-ds-bg-image` 标记。注入的全局样式表在属性存在时把基础 token（`--dsw-alias-bg-base`、`--dsw-specific-sidebar-fill`）覆盖为透明，使结构性表面——应用框架、会话区、详情区、侧边栏——让位于图片；需要对比度的内容元素（卡片、代码块、按钮）保留自身填充。General 设置行的上传（含大小/类型校验）、预览与移除由该行提供。图片以**磁盘文件**持久化（在 `/bg/current` 提供）——settings 文档只存短 URL，绝不存数兆 base64——重启后依然有效且不撑大设置文件。
- **工作区统计费用浮层。** 一个 `conversation.composer.dock` 项以 `position: fixed` 钉在视口右上角，展示当前会话的持久 `sessionStats` 数据（无该投影的装配回退到窗口折叠），外加**其工作区下全部会话以及这些会话下全部子智能体会话**的 token 与花费（子智能体拥有自己的会话，不必挂到工作区；父目录与会话行的 parent id 提供父子边）：每个会话通过会话列表中其行携带的投影值上报 token，当前会话则用其实时投影。花费按会话计价——本客户端持有已结算消息的会话按每条消息自身的模型与结算时间计费（因此 deepseek 这类分时模型在高峰/低谷价间切换，按长度分档的模型选取覆盖输入长度的档位），仅通过投影得知的会话按卡的 `default` 费率估算，因为线上投影只带分桶总量、没有模型归属；因此按模型的拆分行仅在只有一个会话参与时显示。卡片以工作区总额为主视觉，其下用一条占比条把总额拆成输入 / 缓存 / 输出三档，并在图例里给出各自的精确金额；总 token 与 token 三段以 chip 呈现；每个有贡献的模型单列一行，带自己的占比条与小计；计时与缓存命中率等放在最后作为最安静的一行。展开后还显示**本月估算花费与月度预算的对比**、**当前会话的 token 时间线**（5 分钟 / 1 小时 / 1 天一格，最多 24 格）、多会话参与时的**各会话 token 与花费行**，以及 host 进程（上次轮询以来的 CPU、常驻内存、运行时长）与机器负载、内存的**运行状态读数**，卡片展开期间每两秒轮询一次。收起时是一枚胶囊，只带总额与 token 三段。**费率卡**（每 100 万 token 人民币价）是内置 `src/client/model-pricing.json` 种子，由 amaxsmp 网关价格一次性换算而来；General 设置中的**模型费率卡**行以 JSON 编辑并持久化到 settings 文档，因此自定义卡重启后依然有效并立即重新计价。未知模型回退到卡的 `default` 项。General 设置中的**月度预算**行保存本月花费对比所用的 CNY 上限；留空表示不设预算。
- **SSH/SFTP 面板。** 一个 `conversation.view` 标签页，提供已保存连接选择、远程命令探测、交互式 PTY 与 SFTP 目录/文件操作。控制操作使用生成的 `ssh` Remote 命名空间；PTY 输出与退出使用共享 Remote Event 流；文件传输使用经过认证的 Host Fetch 路由。
- **论文工作台页面。** 一个 `main` 根槽的全局面板，由自己的 `sidebar.panellist` 入口进入，与插件页并列。页面顶部四个标签各自打开一个独立的整屏子界面：论文阅读器页面（由已挂载的阅读器插件经 `paper.workbench.read` 子座位提供）、harness 会话本身（经 `paper.workbench.conversation` 子座位就地渲染公开的 `conversation.content` Factory）、本包的 LaTeX 面板与本包的 Git 面板。非活动子界面保持挂载但隐藏，切换标签不会重新加载书库或重放会话。写作与版本经全局 `useSessions` 列表（`retainedBy.mainView`）读取会话所展示的工作区。嵌入的会话 occurrence 继承渲染器的 `session-maybe` 绑定，因此页面既不需要 SessionProvider，也不需要从 `ui-conversation` 值导入；未挂载阅读器包时，阅读子界面回退为打开右侧栏阅读器的入口。
- **Git 面板。** 一个 `conversation.view` 标签页（轨迹标签之后的第一个视图标签），覆盖浏览器当前工作区内发现的每个仓库：分支与领先/落后、按冲突 / 暂存 / 更改 / 未跟踪分组的工作树变更（含逐文件 diff 抽屉，图片并排对比并可全屏）、可用 LLM 按可编辑提交规则生成信息的提交框，以及历史提交图。操作包括暂存、取消暂存、放弃、删除、提交（及提交并推送）、撤销提交、推送、拉取、分支切换与新建、储藏、重置、清除，以及完成或中止合并。
- **LaTeX 面板。** 一个 `conversation.view` 标签页，基于本机 TeX 发行版提供类似 Overleaf 的流程：项目发现、文件树、`.tex` 就地编辑、xelatex 编译（经 ctex/xeCJK 支持中英文，引用文献时自动跑 bibtex）、缓存结果的 PDF 实时预览、项目字体安装、`tlmgr` 包安装、构建产物清理，以及针对整份文件或当前选区的 LLM 写作助手。编译将项目镜像到临时目录，工作区不会残留构建产物。
- **Excalidraw 画布标签页。** 一个 `conversation.view` 标签页，在文档内直接嵌入 Excalidraw 白板（无 iframe）。画布通过 `/scene/current` 与 `/scene/write` 将场景文件持久化到 `<workspace>/.dsh/excalidraw/scene.json`——与 `@reachforstar/dsh-tool-excalidraw` 中模型面向的 `excalidraw_*` 工具读写的是同一文件，因此模型绘制的内容通过指纹轮询实时出现。Excalidraw 及其依赖内联进 client bundle（体积大）；react/react-dom 来自平台。
- **不做文件浏览标签页。** 文件浏览与预览由内置的右侧栏「工作区文件」树与文档预览面板提供；本包不再提供重复的文件视图。
- **自动上下文压缩阈值。** General 设置行选择上下文压力比例（50–80%，未设置时用 80% 默认值），达到该比例时会话压缩后端自动压缩。选择持久化在 `ui-polish` settings 文档；node 半每步读取，低于默认值时在 `agent/pre-step` 测量压力，并请 agent 自身的压缩服务（经 roster 的 agent 寻址服务面）先压缩——绝不与内置 0.8 监听器重复压缩。

host 半在 host webserver 上注册 `/git`、`/latex`、`/bg`、`/scene` 路由前缀，按请求将每个 `cwd` 对照活动工作区注册表解析（切换工作区无需重启即可切换仓库，嵌套仓库或 worktree 经自身路径解析），并通过 `execFile` 以数组参数运行 `git`（不经 shell）。包含 `..` 或分隔符的路径被拒绝，未知 cwd 回退到 host 进程 cwd，非仓库目录显示安静提示。

-----

<a id="understand-the-implementation"></a>
## 理解实现

npm 包包含 `lib/client.js` 和全部 `lib/client.*.js` 同目录文件。同步 runtime 文件必须在入口激活前注册，画布懒加载文件也必须随安装包交付。

<details>
<summary>实现细节——点击展开</summary>

浏览器半注册独立的设置行与会话 slot；host 半拥有背景、工作区、Git、LaTeX、Excalidraw 和 SSH/SFTP 路由。设置值通过 `settingsScope` 传递；SSH 控制调用使用生成的 `ssh` Remote 命名空间，PTY 事件使用共享 Remote Event 流，文件传输使用认证后的 Fetch 路由。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Web 应用 bundle](../../bundle/web-app/README.zh.md)——发布的 Web 组合。
- [SSH 能力](../../remote/ssh/README.zh.md)——与提供方无关的 SSH 连接和 SFTP 契约。
- [Host SSH Remote 网关](../../host/ssh-remotes/README.zh.md)——面向浏览器的 SSH 方法与路由。
- [配置目录](../../../docs/config-catalog.zh.md)——完整的组合字段。

-----

## 安装

像内置 client 插件一样，把本插件作为 web-app bundle（`cordis.patch.yml`）中的 browser-roster 行挂载；内置 `dsh-web-app` patch 已包含该行：

```yaml ignore-check
- id: ui-polish
  name: '@reachforstar/dsh-client-ui-polish'
```

模型面向的白板工具（`excalidraw_read`/`write`/`draw`/`export`）位于独立的 [`@reachforstar/dsh-tool-excalidraw`](../../fs/tool-excalidraw/README.zh.md) 包中，通过 agent-preset 行挂载（内置 `standard` preset 已包含该行）：

```yaml ignore-check
- id: tool-excalidraw
  name: '@reachforstar/dsh-tool-excalidraw'
```

node 半通过 `ctx.inject` 等待可选的 `settings` 与 `webServer` 服务，因此在缺少它们的组合中插件也能无害加载。

## 设置

插件拥有用户设置文档中的 `ui-polish` 命名空间（由 `PolishSettingsSchema` 校验）：

| 字段 | 类型 | 默认 | 含义 |
|---|---|---|---|
| `backgroundImage` | `string`（URL） | 缺省 | 已服务的背景图（`/bg/current`）或旧式 data URL；缺省即清除背景。 |
| `compactionThresholdRatio` | `number`（0.5–0.8） | 缺省（harness 0.8） | node 半请求会话压缩服务压缩时的压力比例。 |
| `modelPricing` | `string`（JSON） | 缺省（内置种子卡） | 为统计浮层计价的用户编辑费率卡；见下节“模型费率卡”。 |
| `monthlyBudget` | `number`（≥0） | 缺省（不设预算） | 统计浮层对比本月估算花费所用的 CNY 上限。 |

背景图与压缩阈值字段来自原独立插件；费率卡是整合包的扩展（见下一节）。

## 模型费率卡

统计浮层按每条已结算助手消息自身模型的费率与结算时间，对照费率卡（每 100 万 token 人民币价）计价。内置卡位于 `src/client/model-pricing.json`，由 amaxsmp 网关价格快照换算而来；General 设置中的**模型费率卡**行以 JSON（`{ default, models }`）编辑并持久化到 `modelPricing`。保存的卡重启后依然有效并立即重新计价；非法 JSON 或非有限价格会以字段级消息被拒绝，不持久化任何内容。未知模型回退到卡的 `default` 项；分时模型（deepseek）在高峰/低谷边界切换，按长度分档的模型选取覆盖计费输入的档位。

## Host 路由

node 半在 host webserver 上注册五个前缀；每个请求都携带工作区 `cwd`（GET 在 query、POST 在 JSON body），按请求对照活动工作区注册表解析：

| 路由 | 方法 | 用途 |
|---|---|---|
| `/git/repos` | GET `?cwd` | 工作区内发现的仓库，含嵌套仓库与 worktree。 |
| `/git/status` `/git/branches` `/git/log` | GET `?cwd` | 分支与领先/落后、porcelain 分组与合并状态、分支列表，以及可带 diffstat 总量的提交元数据。 |
| `/git/show` `/git/blob` | GET `?cwd&ref&path` | 取某个版本的文件；图片预览取原始 blob 字节。 |
| `/git/diff` | POST `{cwd, path, staged, untracked}` | 单文件的工作树或索引 diff。 |
| `/git/stage` `/git/unstage` `/git/discard` `/git/clean` | POST `{cwd, paths}` | 索引与工作树变更。 |
| `/git/commit` `/git/undo-commit` | POST `{cwd, message, paths, push}` | 提交指定路径（可选推送），或软重置上一次提交。 |
| `/git/push` `/git/pull` `/git/switch` `/git/stash` `/git/reset` | POST `{cwd, ...}` | 推送、抓取并合并上游、切换或新建分支、列出/储藏/弹出储藏，以及软/混合/硬重置。 |
| `/git/merge-abort` `/git/merge-complete` | POST `{cwd}` | 中止或完成进行中的合并。 |
| `/git/rules` `/git/models` | GET `?cwd&repo` | 生效的提交规则及其来源，以及生成器的模型目录。 |
| `/git/rules-save` `/git/rules-reset` `/git/generate` `/git/generate-cancel` | POST | 保存或清除提交规则；以 NDJSON 流式返回生成的提交信息，或取消生成。 |
| `/latex/projects` `/latex/list` `/latex/read` `/latex/write` | POST `{cwd, dir, path}` | 项目发现、文件树、文件内容与就地保存。 |
| `/latex/compile` `/latex/clean` `/latex/fonts` `/latex/ai` | POST `{cwd, dir, ...}` | 编译到临时镜像（xelatex 加 bibtex）、删除构建产物、列出或安装字体与 `tlmgr` 包，以及运行 LLM 写作助手。 |
| `/latex/pdf` | GET `?cwd&dir&main` | 上次成功编译的缓存 PDF。 |
| `/bg/current` `/bg/upload` `/bg` | GET/POST/DELETE | 已持久化的背景图文件、上传与删除。 |
| `/scene/current` `/scene/write` | POST `{cwd, scene}` | 工作区 Excalidraw 场景 JSON，或覆盖它。 |
| `/stats/process` | GET | 进程 CPU（上次轮询以来）、常驻与堆内存、运行时长，以及机器负载与机器内存。 |

`git` 通过 `execFile` 以数组参数运行——不经 shell，因此路径与提交信息永不进入 shell。包含 `..` 或路径分隔符的路径被拒绝，未知 `cwd` 回退到 host 进程目录（浏览器标签页随后显示非仓库提示）。进程统计路由每次请求采样一次 host 进程与机器，CPU 百分比覆盖同一 webserver fiber 上一次采样以来的区间。

## Slots

浏览器半注册进下列 slot：

| Slot | id | 用途 |
|---|---|---|
| `settings.general.item` | `polish-background` | 背景图上传 / 预览 / 移除。 |
| `settings.general.item` | `polish-compaction` | 自动压缩阈值选择。 |
| `settings.general.item` | `polish-pricing` | 模型费率卡 JSON 编辑器。 |
| `settings.general.item` | `polish-budget` | 统计浮层所用的月度预算。 |
| `conversation.composer.dock` | `polish-stats` | 工作区统计费用浮层（钉在视口）。 |
| `main`（键控） | `paperWorkbench` | 论文工作台全局面板（阅读 / 实验 / 写作 / 版本）。 |
| `main` 子槽 `paper.workbench.read` | — | 阅读器插件填充的可嵌入页面座位（session-maybe）。 |
| `main` 子槽 `paper.workbench.conversation` | — | 本包填充的共享会话正文座位（session-maybe）。 |
| `sidebar.panellist` | `paperWorkbench` | 工作台的侧边栏入口与图标。 |
| `conversation.view` | `git` | Git 面板（仓库、状态、diff、提交、推送、日志）。 |
| `conversation.view` | `latex` | LaTeX 项目编辑器，含 xelatex 编译与 PDF 预览。 |
| `conversation.view` | `excalidraw` | Excalidraw 白板标签页。 |
| `conversation.view` | `ssh` | SSH/SFTP PTY 面板。 |

<a id="model-experience"></a>
## 模型体验

无。本插件是纯客户端展示加 host HTTP 与 settings 管道，模型面向的白板工具位于 `@reachforstar/dsh-tool-excalidraw`。

#### KV Cache effect

无。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **固定定位浮层**——统计卡以 `position: fixed` 自钉（独立插件无法重排核心布局），因此无论 composer 自身位置如何都覆盖视口一角。
- **token 覆盖透明**——背景图激活时，所有绘制基础 token 的表面都变透明，包括部分读取 `--dsw-alias-bg-base` 的内容元素（如代码块），在复杂图片上可能降低对比度。
- **纯文本编辑**——Git 面板在等宽 textarea 中编辑，而非语法高亮编辑器；LaTeX 编辑器同样为纯文本 textarea。
- **依赖本机 TeX**——LaTeX 面板用本机 TeX 发行版（`xelatex`、`bibtex`、`tlmgr`）编译；缺少发行版时报引擎缺失错误，而非降级预览。
- **四段是标签式子界面**——同一时刻只有一个子界面占满内容区，其余保持挂载但隐藏。嵌入的会话格保留 composer，并与主会话共用同一份草稿与视图状态；键控 `main` 槽同一时刻只挂载其中一个，因此不会争抢草稿写入者。
- **阅读格依赖阅读器插件**——未挂载 `@reachforstar/dsh-client-ui-paper-reader` 时显示回退入口，先回到会话再打开阅读器；标签注册表中没有阅读器类型时报告不可用。
- **背景上传上限**——图片上限 10MB（提供的是磁盘文件副本；settings 文档只保留 URL）。
- **包体积**——Excalidraw 画布标签页将白板库内联进 client bundle（未压缩约 12 MB），整个插件包较重；画布标签页是该体积的唯一消费者。
- **月度归属**——线上 token 投影不带逐消息时间戳，因此除当前会话外的会话在其列表行本月更新时，把上报的全部投影计入本月；当前会话因本地持有已结算消息而精确。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>供维护者参考的工作上下文——点击展开</summary>

无。

</details>
