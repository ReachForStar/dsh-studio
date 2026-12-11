---
title: 论文工作台子界面：槽座位与 Factory 复用（2026-12-10）
type: decision
tags: [论文工作台, 子界面, Conversation Factory, session-maybe, 槽座位, 绘图]
created: 2026-12-10
updated: 2026-12-11
sources: []
status: active
---

# 论文工作台子界面：槽座位与 Factory 复用（2026-12-10）

## 背景（现状与约束）

第一版工作台（见[已取代的布局决策](2026-12-10-paper-workbench-layout.md)）把阅读与实验做成「回到会话」的跳转门。用户明确否定了这一形态：跳转门不是工作台内容，要求各阶段由工作台页面本身渲染。用户随后又明确：阅读、写作、实验、版本各自是一个独立的子界面，不是挤在一屏的格子。因此最终形态是**顶部标签切换的独立整屏子界面**，各阶段都由工作台页面渲染。2026-12-11 追加：绘图（Excalidraw 白板）成为第五个子界面，原先的 `conversation.view` 白板标签页移除。

实现前核实的硬约束（源码为准）：

| 约束 | 证据 |
| --- | --- |
| 全局面板占 `main` 键控槽，作用域是 `root`，拿不到 `useSession` | `packages/client/ui-slots/src/client/index.ts` 的作用域标准属性；`ui-session` 的合并只给 session / session-maybe |
| 根渲染树外层已包 `<ScopeProvider scope="session-maybe">`，绑定 `uiSession.adapter.current`（`mainView` 保留的会话） | `ui-renderer/src/client/scoped-slots.tsx` 的 `renderRoot`；`ui-session` 的 `publishMain` |
| `conversation.content` 是公开的 Slot Factory，每个渲染器创建的组件无条件收到 `renderFactorySlot`；occurrence 继承渲染位置的会话绑定 | `ui-slots` 的 `PropsRenderFactories`；`ui-conversation/src/client/apply.ts` 的 `registerFactory` |
| 跨功能插件禁止值导入；`conversationPhase` 是 `ui-conversation` 的值导出 | `packages/client/tsdown.client.ts` 的 `dsh-client-bundle-purity` |
| `conversation.session` 只由其 Factory 定义授权，页面不能直接渲染别人的子槽 | `scoped-slots.tsx` 的 `renderSlot` 绑定与 Factory children 授权 |
| 官方对话侧栏已有同型先例：子槽声明 + `SessionProvider`/session 标准属性 + `renderFactorySlot` | `ui-subagent/src/client/sidebar-chat/index.tsx`、`experimental/client-ui-sidechat/src/client/views.tsx` |

## 备选方案（各方案优劣）

### 实验段（会话正文）

| 方案 | 做法 | 优点 | 缺点 |
| --- | --- | --- | --- |
| A. 保留跳转门 | 点「实验」时 `selectPanel(null)` 回到 Conversation | 零改动 | 实验不同屏；用户已否定 |
| B. 复制会话渲染树 | 工作台自己声明 `conversation.session` 并重建 store/input/projection | 完全自持 | 与单声明者约束冲突，等于复制整棵会话树 |
| C. 声明 session-maybe 子槽 + 就地渲染 `conversation.content` | `main` 注册声明 `paper.workbench.conversation`，组件按名字调用 Factory | 复用同一棵生产渲染树；零上游改动；继承当前会话绑定 | 需要一个 ui-polish 自有的子槽与组件 |
| D. 新增上游 Factory / 导出组件 | 让 `ui-conversation` 提供 `conversation.embed` 或导出 `ConversationContent` | 语义集中 | 导出组件被纯性门禁拒绝；新增 Factory 扩大上游合并面，当前无必要 |

推荐并选定 **C**。

### 阅读段

| 方案 | 做法 | 优点 | 缺点 |
| --- | --- | --- | --- |
| A. 保留「打开右侧栏」门 | 工作台先回会话再开右侧栏阅读器 | 零改动 | 阅读不同屏 |
| B. 阅读器包注册可嵌入页面 | `ui-paper-reader` 抽出 `PaperReaderPage`，注册到 `paper.workbench.read`；工作台 `renderSlot` 渲染 | 页面内嵌、复用同一组件 | 阅读器需 type-only 依赖 ui-polish 的槽声明 |
| C. ui-polish 值导入阅读器组件 | 直接 import | 接线直观 | 纯性门禁拒绝，且会静默内联第二份组件 |

推荐并选定 **B**。

## 决策（选定方案）

- `ui-polish` 的 `main` 注册声明两个 `session-maybe` 子座：
  - `paper.workbench.read`：由 `ui-paper-reader` 注册 `PaperReaderPage`。
  - `paper.workbench.conversation`：由 `ui-polish` 注册 `PaperWorkbenchConversation`，向 Factory 传入 `variant: 'embedded'`、阶段与 `onWorkspaceSelected`。
- 工作台页面改为标签式独立子界面：顶部五个标签（阅读 / 实验 / 写作 / 版本 / 绘图），同一时刻只有一个子界面占满内容区；其余子界面保持挂载、用 `hidden` 隐藏，切换不卸载。绘图子界面直接渲染本包的 `ExcalidrawPanel`，该面板不再注册为 `conversation.view` 标签页。
- 阶段判据在 `PaperWorkbenchConversation` 内按 `ui-subagent` 先例复刻（`activeTargets` / `blank` / `awaitingFirstTurn` / `running` / `promptAttempted`），不导入 `conversationPhase`。
- `ui-paper-reader` 的 `ask` 在 `inputActions === undefined` 时返回 false（工作台无会话时 composer 不在），页面组件与右侧栏 tab 共用。
- 阅读器未挂载时，阅读子界面回退为第一版的「打开右侧栏阅读器」入口。

## 理由（决策依据）

- Factory 是仓库为跨宿主复用会话正文设计的公开缝：它自带 children 授权，occurrence 继承渲染位置的会话绑定，页面无需重建 store、View 名册或输入面。
- 根树外层已有 `session-maybe` 绑定，因此 `main` 条目声明子槽后，子组件拿到的是 `mainView` 正在展示的会话，不需要新增 `SessionReferenceSourceMap` 或 `retain` 生命周期。
- 阅读器只依赖会话标准属性，不依赖右侧栏框架；把它注册成页面座位即可复用，不必改注入链。
- 标签切换只隐藏、不卸载：切回阅读不会重新拉取书库，切回实验不会重放会话正文。这是「独立子界面」与「跳转门」的关键差别——内容始终属于工作台。

## 后果（影响与后续）

- 新增两个 SlotMap 键与一个 ui-polish 注册者；`slot-catalog.ts` 需重新生成并提交。
- `ui-paper-reader` 增加对 `@reachforstar/dsh-client-ui-polish` 的 type-only 引用（devDependency + tsconfig reference）；入口通过再导出页面 props 类型让声明文件携带槽键合并。
- 工作台与主会话共用同一份草稿与 View 状态；键控 `main` 槽同一时刻只挂载一个，因此不会并发写草稿。
- 同一时刻只有一个子界面可见；非活动子界面仍挂载并保持各自状态（阅读器打开的论文、滚动的会话、表单输入）。
- 已知限制：未挂载阅读器包时阅读子界面退回跳转门；嵌入会话沿用会话当前选中的 View，不强制固定 Chat；当前标签不持久化，刷新后回到阅读。
