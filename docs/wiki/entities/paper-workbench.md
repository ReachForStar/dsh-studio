---
title: 论文工作台（ui-polish 的全局面板）
type: entity
tags: [论文工作台, 全局面板, main 槽, 阅读, 实验, 写作, 版本, 绘图, 子界面]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 论文工作台（ui-polish 的全局面板）

## 职责

`@reachforstar/dsh-client-ui-polish` 在根作用域的 `main` 键控槽注册全局面板 `paperWorkbench`（与插件页并列），并在 `sidebar.panellist` 提供一级入口。页面顶部有五个标签，每个标签打开一个独立的整屏子界面：

| 阶段 | 承载物 | 实现 |
| --- | --- | --- |
| 阅读 | 论文阅读器页面 | `ui-paper-reader` 抽出 `PaperReaderPage`，注册到 `paper.workbench.read` 子座，工作台 `renderSlot` 渲染 |
| 实验 | 当前 harness 会话正文 | 工作台的 `PaperWorkbenchConversation` 在 `paper.workbench.conversation` 子座内按名字渲染公开的 `conversation.content` Factory |
| 写作 | 本包的 `LatexPanel` | 页面内就地渲染 |
| 版本 | 本包的 `GitPanel` | 页面内就地渲染 |
| 绘图 | 本包的 `ExcalidrawPanel` | 页面内就地渲染；原先的 `conversation.view` 标签页已移除 |

## 关键文件

| 文件 | 职责 |
| --- | --- |
| `src/client/PaperWorkbenchPage.tsx` | 标签式子界面、两个子座声明、阅读子界面回退入口 |
| `src/client/PaperWorkbenchConversation.tsx` | 实验格：复刻会话阶段判据并调用 `conversation.content` Factory |
| `src/client/PaperWorkbenchIcon.tsx` | 侧边栏入口图标 |
| `src/client/ExcalidrawPanel.tsx` | 绘图子界面：白板场景读写，同时支持会话座位与 root 座位 |
| `src/client/PaperWorkbenchPage.module.css` | 标题与标签条、整屏子界面容器 |
| `src/client/index.ts` | `main` 与 `sidebar.panellist` 注册；子座 `children` 声明；`openWorkspace` 注入 |
| `src/client/panel-workspace.ts` | `workspacePathOf`（会话作用域）与 `viewedWorkspacePathOf`（根作用域，按 `retainedBy.mainView` 找会话） |

## 布局约束（源码核实）

- 全局面板占 `main` 键控槽（`ui-layout/src/client/index.ts`），作用域是 `root`；页面本身没有 `useSession`/`useConversation`。
- `main` 条目声明 `session-maybe` 子槽后，渲染器为子座合成会话标准属性；根树外层的 `ScopeProvider('session-maybe')` 绑定当前 `mainView` 会话，因此子座拿到的是正在展示的会话，无需 `SessionProvider` 或 `retain`。
- `conversation.content` 是公开 Factory，每个渲染器创建的组件都收到 `renderFactorySlot`；occurrence 继承渲染位置的作用域绑定，不接受独立寻址的会话。
- 客户端跨包值导入被 `dsh-client-bundle-purity` 拒绝：`conversationPhase` 不能导入，实验格在本地复刻三段判据；`ui-paper-reader` 只 type-only 引用 `ui-polish/client` 的槽声明。
- 键控 `main` 槽同一时刻只渲染一个条目：工作台与主 Conversation 不会并发挂载，因此不会争抢草稿的单写者座位。
- `LatexPanel`/`GitPanel`/`ExcalidrawPanel` 同时服务会话座位与 root 座位，三个面板必须无条件调用 `useSessions`：若把它放进 `useMemo` 工厂，缓存命中时该 hook 不再执行，后续 hook 位置错位，React 会拒绝渲染（真实浏览器实测为 React #311）。

## 行为要点

- **阅读子界面**：`renderSlot('paper.workbench.read', …)`；阅读器已挂载时显示完整页面，未挂载时回退为「打开论文阅读器」（先 `selectPanel(null)` 回会话，再经 `ctx.sidebarRight.openTab` 打开右侧栏 tab）。
- **实验子界面**：`renderSlot('paper.workbench.conversation', …)`，注册组件计算 `settling` / `hero` / `active` 后调用 `renderFactorySlot('conversation.content', { variant: 'embedded', phase, hero, onWorkspaceSelected })`。无会话时显示 hero；hero 中选工作区走 `ctx.get('uiWorkspace').openWorkspace`，服务缺失时明确报错。
- **写作 / 版本 / 绘图子界面**：`LatexPanel` / `GitPanel` / `ExcalidrawPanel` 在根作用域下经 `viewedWorkspacePathOf` 取会话所展示的工作区；项目发现、编辑、编译、PDF 预览、Git 多仓库操作与白板场景读写保持不变。
- **新会话入口**：`ui-polish` 观察 `ctx.sessions.list`；首个 ready 快照播种已知会话，之后新出现的 blank 会话在微任务里选择 `paperWorkbench`。启动恢复、切换历史会话与取消归档不触发。面板未注册或布局拒绝时保持 Conversation。
- **标签切换**：同一时刻只有一个子界面占满内容区；其余子界面保持挂载、用 `hidden` 隐藏，切换不会重新拉取书库或重放会话。
- **文案**：`paper.*` 键在 8 语言字典中维护；五个标签由页面统一渲染。

## 验证

- `tests/paper-workbench-page.client.spec.tsx`：默认阅读标签、五段保持挂载、标签切换只显示一个子界面（含绘图标签）、两个子座渲染、阅读子界面两种回退、会话子界面缺失回退、写作/版本/绘图按工作区渲染、`viewedWorkspacePathOf` 三个分支、图标。
- `tests/paper-workbench-conversation.client.spec.tsx`：无会话、未绑定 Conversation、blank/loading、summary blank、promptAttempted、running、activeTargets、awaitingFirstTurn 的阶段判定。
- `tests/apply.client.spec.ts`：`main`/`sidebar.panellist`/实验子座注册、dispose 回收、`openWorkspace` 成功与缺失服务的失败路径。
- `ui-paper-reader/tests/apply.client.spec.ts`：右侧栏 tab 与工作台页面两处注册；`paper-reader.client.spec.tsx`：无 `inputActions` 时 `ask` 降级。
- 新增与改动文件逐文件 100% 覆盖；`ui-polish` + `ui-paper-reader` 1029 项测试通过；`typecheck`、`lint`、`build:artifacts`、`build:check`、`test:docs` 通过。

## 已知限制

- 未挂载 `@reachforstar/dsh-client-ui-paper-reader` 时，阅读子界面退回「打开右侧栏阅读器」的跳转门。
- 实验子界面沿用会话当前选中的 View，不强制固定 Chat；与主 Conversation 共用 View 与草稿状态。
- 五段是标签式独立子界面，不能同时看到全部五段。
- 工作台不持久化当前标签；刷新后回到阅读。

## 关联页面

- [论文阅读器](ui-paper-reader.md)
- [LaTeX 面板](latex-panel.md)
- [fork Web 面板](fork-web-panels.md)
- [四段子界面决策](../decisions/2026-12-10-paper-workbench-sub-interfaces.md)
- [旧布局决策（已取代）](../decisions/2026-12-10-paper-workbench-layout.md)
- [论文工作台定位规格](../specs/paper-workbench-positioning.md)
