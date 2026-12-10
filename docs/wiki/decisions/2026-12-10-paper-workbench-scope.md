---
title: 论文工作台的壳位置与实验段范围（2026-12-10）
type: decision
tags: [论文工作台, 定位, 工作台壳, 实验段, 待拍板]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: draft
---

# 论文工作台的壳位置与实验段范围（2026-12-10）

> 状态：备选方案已整理，决策待用户拍板。拍板后把「决策」段改为选定方案，本页转 `status: active`。

## 背景（现状与约束）

产品定位改为论文工作台（读论文 → 跑实验 → 写论文），但三段能力现状不同、座位不同：

- 阅读：`ui-paper-reader`，右侧栏页（`sidebarRightTabs`，`kind: 'paperReader'`，`priority: 'builtin'`）。
- 写作：`ui-polish` 的 LaTeX 面板，顶部标签环（`conversation.view`，`order: 27`；同一环还有 Git 20、画布 25、SSH 30）。
- 实验：无专用表面；可复用的通用能力为 `jobs`（后台任务注册与 `tool-jobs`）、`terminal`（持久终端）、`remote/ssh` + `remote/fs-sftp` + `remote/subprocess-sftp`（远端工作区）、`workflow`。

约束：

- 新增行为走插件扩展点，不改 `agent-loop`（仓库约定）。
- 客户端文案归 locale，8 语言；新增客户端包需按 fork 包门禁清单接线。
- 实验段禁止 mock 与假数据；真实运行、真实日志。
- 品牌规范禁止用「DeepSeek Harness」命名子产品，可用「DSH」缩写或自有名（`BRAND_GUIDELINES.zh.md`）。
- 右侧栏与顶部标签环是两套独立注册面，跨面跳转需要显式调用 `ctx.sidebarRight.openTab` / `ctx.layout`。

## 备选方案（各方案优劣）

### 决策一：工作台壳的位置

| 方案 | 优点 | 缺点 |
| --- | --- | --- |
| A. 顶部标签环新增「论文」总览标签页（`conversation.view`，order 15，排在 Git 前） | 与写作段同座位；标签环是会话主视图；一个壳内并列三段 | 阅读器在右侧栏，跨座位跳转；总览页本身要做三段导航与状态汇总 |
| B. 右侧栏新增「论文工作台」页（`sidebarRightTabs`） | 与阅读器同座位，跳转最少 | 右侧栏宽度不适合承载 LaTeX 编辑与实验日志/曲线；写作段仍要跳回顶部环 |
| C. 新建全局页（`ui-layout` 的 global panel） | 空间最大，可做项目级中枢（论文库、实验台账、稿件） | 脱离会话上下文；新增全局导航面，成本最高；与「同一会话内完成全流程」的目标不一致 |

```mermaid
flowchart LR
  subgraph 会话视图
    TOP[顶部标签环<br/>对话 / 轨迹 / 论文 / Git / 画布 / LaTeX / SSH]
    SIDE[右侧栏<br/>论文阅读 / 文件 / 文档预览 / 终端]
  end
  TOP --> W[论文工作台壳]
  W --> R[阅读]
  W --> E[实验]
  W --> L[写作]
  SIDE --> R
```

推荐 A：壳放顶部标签环，阅读、实验、写作作为壳内三段；阅读段保留右侧栏页，由壳提供「打开阅读页」按钮（`ctx.sidebarRight.openTab('paperReader')`），避免迁移阅读器。

### 决策二：实验段的最小范围

| 方案 | 内容 | 评价 |
| --- | --- | --- |
| A. 运行 + 日志 + 产物 | 工作区约定 `experiments/<run-id>/`：`run.json`（命令、参数、起止、退出码、工作目录）、`stdout.log` / `stderr.log`、`artifacts/`；面板列出 runs、实时看日志、预览图片产物 | 最小闭环，可与 LaTeX 图片补齐直接联动；不引入外部依赖 |
| B. A + 实验台账与曲线 | 增加指标文件约定（JSONL/CSV），面板画曲线、跨 run 对比 | 价值高，但需要先定指标格式与解析规则，工作量约为 A 的两倍 |
| C. A + 直接嵌入 TensorBoard / wandb | iframe 或端口转发嵌入现有工具 | 依赖重；远端 SSH 场景要额外端口转发；与「工作区约定」的轻量路线冲突 |

推荐先做 A，B 作为下一里程碑；C 不在本轮。

### 决策三：既有定制如何叙述

| 方案 | 内容 |
| --- | --- |
| A. 保留全部，工作台作为首节，星域 / A2A / Pi / GUI 打磨降为「能力底座」小节 | 叙事聚焦新定位，同时不否认既有功能 |
| B. 保留但移到 README 文末附录 | 首屏更干净，但发现性下降 |
| C. 隐藏或删除相关段落 | 不建议：功能仍在，删除会造成文档与实现不一致 |

推荐 A。

### 决策四：本轮落地面

| 方案 | 内容 |
| --- | --- |
| A. 只写 wiki 规格与决策备选，代码与 README 下一轮再做 | 风险最低，等待拍板 |
| B. 规格 + README 双语首段改写 | 定位先对外成立；需确认既有定制的新叙述位置 |
| C. 规格 + README + 用户指南首页 + manifest 显示名 | 全量对外一致；manifest 改名影响 PWA 安装名，需额外确认 |

推荐 B。

## 决策（选定方案）

待拍板。上表推荐顺序：决策一 A、决策二 A、决策三 A、决策四 B。

## 理由（决策依据）

- 壳放顶部标签环：写作段与实验段都需要大画布；阅读段留在右侧栏可以边读边问，符合现有交互（选中文字插入会话草稿）。
- 实验段先做运行/日志/产物：这三件事直接支撑「跑实验 → 写论文」的闭环，且能复用 `jobs`、`terminal`、SSH/SFTP 与 LaTeX 的工作区图片补齐；曲线与外部工具可以后加。
- 既有定制保留：它们仍是仓库实际能力，定位变化不应造成文档失真；README 的品牌规范约束（不得以 DeepSeek Harness 命名子产品）与命名选择另行确认。

## 后果（影响与后续）

- 选定方案后，规格页的验收标准按选择细化，并更新 `task_todo/task-paper-workbench-positioning.md` 的等待项。
- 若选决策四 B/C，需同步 `README.i18n.yaml` 配对状态并跑 `verify-translation-pairing`。
- 实验段若落地，新建客户端包需要完整门禁接线，并在 `packages/bundle/web-app/cordis.patch.yml` 登记。
- 阅读器若后续迁移到顶部标签环（本次推荐不迁），会改动 `sidebarRightTabs` 注册与标签恢复逻辑，需单独决策页。
