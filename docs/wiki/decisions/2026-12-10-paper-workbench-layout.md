---
title: 论文工作台布局：全局面板与一级入口（2026-12-10）
type: decision
tags: [论文工作台, 布局, 全局面板, main 槽, 会话绑定]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: superseded
---

# 论文工作台布局：全局面板与一级入口（2026-12-10）

> 已被 [论文工作台四段子界面：槽座位与 Factory 复用](2026-12-10-paper-workbench-sub-interfaces.md) 取代。全局面板与一级入口的选型仍有效；阅读与实验的「跳转门」形态已废止。

## 背景（现状与约束）

用户要求「全部调整页面布局，论文工作台为一等公民，下面包含论文阅读器、实验（harness 会话）、论文写作、版本管理」。已确认选择：**全局面板 + 左侧一级入口**，实验即当前对话会话。

实现前核实的硬约束（源码为准）：

| 约束 | 证据 |
| --- | --- |
| 全局面板占 `main` 键控槽，`scope: 'root'` | `packages/client/ui-layout/src/client/index.ts:75` |
| 全局面板只拿到 root 标准源，**没有 `useSession` / `useWorkspaces`** | `ui-session` 的 root 贡献只有 `sessions` 钩子；会话作用域才有 `useSession`（`ui-session/src/client/index.ts:620`） |
| 全局面板激活时右侧栏隐藏 | `RightbarRoot` 只在 `activePanelId === null` 时可见 |
| 会话视图要显式绑定：`SessionProvider session={reference}` | `ui-sidebar-right/src/client/shell/RightbarRoot.tsx` |
| 独立会话引用用 `ctx.sessions.retain(id, { source, facets })`，必须先登记 source | `session-view.ts` + `SessionReferenceSourceMap` 声明合并 |
| `conversation.session` 槽由 `conversation.content` 工厂独占声明 | `ui-conversation/src/client/apply.ts:352` |
| 客户端跨插件值导入被 `dsh-client-bundle-purity` 拒绝 | `scripts/client-bundle-purity.spec.ts` |

最后两条决定了「工作台内嵌 harness 会话」的可行做法：不能在自己的包里 import `ui-conversation` 的组件，只能通过槽授权或标准属性拿到会话渲染。

## 备选方案（各方案优劣）

### 实验分区（harness 会话）如何嵌进工作台

| 方案 | 做法 | 优点 | 缺点 |
| --- | --- | --- | --- |
| A. 工作台只做导航，实验分区用按钮切回会话 | 工作台内点「实验」时 `ctx.layout.selectPanel(null)` 回到 Conversation | 零新绑定、零复制；会话仍是唯一的会话渲染 | 工作台页会被替换，四段不是同屏并列 |
| B. 工作台自己 retain 会话并用 `SessionProvider` 渲染 `conversation.session` | 仿右侧栏 `SidebarSessionView`，`main` 工厂内声明 `conversation.session` 子槽并渲染 | 四段能在同一页并列，最接近「工作台」语义 | 需要新登记 `SessionReferenceSourceMap` 条目；`conversation.session` 已被工厂授权，工作台只能重新声明自己的子槽，等于复制整棵会话渲染树 |
| C. 用 `ui-workspace` 的会话导航把主视图改成工作台内的会话嵌框 | 复用既有导航与保留语义 | 不复制渲染 | 需要改上游包（`ui-conversation` / `ui-workspace`），与「不改上游、插件组合」的约定冲突 |

推荐 **A**：第一版把工作台做成「一级入口 + 四段导航」，实验段直接回到 Conversation。B 作为下一阶段（四段同屏）的独立决策页。

### 版本管理分区

| 方案 | 做法 |
| --- | --- |
| A. 复用 `ui-polish` 的 Git 面板（同包的稳定版 UI） | 与写作段同包，零新增 |
| B. 改为只读「论文仓库状态」摘要，不复制 Git 面板 | 更贴合论文场景，但功能弱 |

推荐 A：工作台内嵌同包的 Git 面板（本包内复用不触发跨包纯性限制）。

### 阅读器与写作面板的座位

| 方案 | 做法 |
| --- | --- |
| A. 工作台内嵌阅读器 | `PaperReaderTab` 属 `sidebar.right.pane.tab` 键控槽，需要 `tabInfo` 注入；在全局面板里缺这套注入 |
| B. 阅读器留在右侧栏，工作台提供「打开阅读器」按钮 | 保留既有交互与注入链；右侧栏在全局面板激活时隐藏，按钮会先 `selectPanel(null)` 再开 |

推荐 B（第一版）。A 需要把 `PaperReaderTab` 从键控槽改成普通组件并补齐 `inputActions`/`useProjection`，属独立重构。

## 决策（选定方案）

- 左侧新增「论文工作台」面板入口（`sidebar.panellist` + `main` 键控槽，`key: 'paper'`），与插件、代码评审并列。
- 工作台页为四段导航：**阅读**（按钮：回到会话并打开右侧栏阅读器）、**实验**（按钮：回到会话，即当前 harness 会话）、**写作**（内嵌本包 `LatexPanel`）、**版本**（内嵌本包 `GitPanel`）。
- 工作台是 `ui-polish` 的新增贡献，不新建包、不改上游。
- 顶部的 `paper` `conversation.view` 标签页保留，作为会话内的快捷入口。

## 理由（决策依据）

- 全局面板拿不到会话绑定，第一版若强行内嵌会话，需要复制整棵会话渲染树，与「简单优先」和「不改上游」两条同时冲突。
- 阅读器与写作面板的注入链差异大，第一版用「跳转 + 同包内嵌」把风险限在 `ui-polish` 内部。
- 版本管理用同包 Git 面板，功能完整且零新增成本。

## 后果（影响与后续）

- 全局面板激活时右侧栏隐藏：阅读器的「打开」按钮需先 `selectPanel(null)`。
- 会话内 `paper` 标签页与全局面板入口并存，两边都指向同一批段；文案需区分「工作台（全局）」与「论文（会话内）」。
- 四段同屏（方案 B、实验内嵌、阅读器内嵌）作为后续独立决策，需先解决会话引用 source 与 `conversation.session` 授权。
- 工作台状态不持久化：刷新后回到当前会话。
