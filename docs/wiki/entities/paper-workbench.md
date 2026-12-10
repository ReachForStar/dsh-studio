---
title: 论文工作台（ui-polish 的全局面板）
type: entity
tags: [论文工作台, 全局面板, main 槽, 阅读, 实验, 写作, 版本]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 论文工作台（ui-polish 的全局面板）

## 职责

`@reachforstar/dsh-client-ui-polish` 在根作用域的 `main` 键控槽注册全局面板 `paperWorkbench`（与插件页并列），并在 `sidebar.panellist` 提供一级入口。页面把论文的四个阶段收在一处：

| 阶段 | 承载物 | 实现 |
| --- | --- | --- |
| 阅读 | 右侧栏的论文阅读器 | 先 `ctx.layout.selectPanel(null)` 回到会话，再经 `ctx.sidebarRight.openTab` 打开 `paperReader` |
| 实验 | harness 会话本身 | 「回到会话」按钮；不另设运行面板 |
| 写作 | 本包的 `LatexPanel` | 在页面内就地渲染 |
| 版本 | 本包的 `GitPanel` | 在页面内就地渲染 |

## 关键文件

| 文件 | 职责 |
| --- | --- |
| `src/client/PaperWorkbenchPage.tsx` | 全局面板页：四阶段导航、阅读/实验两段跳转、写作/版本两段内嵌 |
| `src/client/PaperWorkbenchIcon.tsx` | 侧边栏入口图标 |
| `src/client/PaperWorkbenchPage.module.css` | 页面样式 |
| `src/client/index.ts` | `main` 与 `sidebar.panellist` 注册；`showConversation` 与 `openPaperReader` 注入 |
| `src/client/panel-workspace.ts` | `workspacePathOf`（会话作用域）与 `viewedWorkspacePathOf`（根作用域，按 `retainedBy.mainView` 找会话） |

## 布局约束（源码核实）

- 全局面板占 `main` 键控槽（`ui-layout/src/client/index.ts`），作用域是 `root`。
- 根作用域只有全局标准属性（`useSessions`、`useWorkspaces` 等），没有会话作用域的 `useSession`。因此 `LatexPanel`/`GitPanel` 的 props 把 `useSession` 设为可选，并在缺失时改用 `viewedWorkspacePathOf(useSessions(...))`。
- 全局面板激活时右侧栏隐藏（`RightbarRoot` 的 `visible = activePanelId === null`），所以阅读段只能「先回会话，再开阅读器」。
- 客户端跨包值导入被 `dsh-client-bundle-purity` 拒绝；工作台因此落在 `ui-polish` 内，复用同包的写作与版本面板。

## 行为要点

- **阅读段**：`openPaperReader` 先查 `sidebarRightTabs.entries()` 里的 `@reachforstar/dsh-client-ui-paper-reader`，再查 `sidebarRight` 服务；任一缺失就显示不可用提示，不抛错。
- **实验段**：明确说明实验就是当前会话；按钮调用 `ctx.layout.selectPanel(null)` 交还会话。没有独立的运行台账、日志面板或命令启动器。
- **写作段**：`LatexPanel` 在根作用域下经 `viewedWorkspacePathOf` 取会话所展示的工作区；项目发现、编辑、编译、PDF 预览与 AI 写作保持不变。
- **版本段**：`GitPanel` 用同一方式取工作区；多仓库卡片、diff、提交、历史等保持不变。
- **文案**：`paper.*` 键在 8 语言字典中维护；四个阶段标签由页面统一渲染。

## 验证

- `tests/paper-workbench-page.client.spec.tsx`：四阶段切换、阅读段两种结果、实验段回到会话、写作段挂载 LaTeX、版本段挂载 Git、`viewedWorkspacePathOf` 三个分支、图标渲染。
- `tests/apply.client.spec.ts`：`main` 与 `sidebar.panellist` 的注册、面板标签、阅读器打开与 `showConversation` 的 `selectPanel(null)`。
- `ui-polish` 全量 799 项通过；新增文件逐文件 100%（语句/分支/函数/行）。
- 手工：`dsh web` 启动后左侧出现「论文工作台」入口，四阶段可切换，实验段回到会话，阅读段打开右侧栏阅读器。

## 已知限制

- 阅读器与写作面板不在同一屏并列：阅读器依赖右侧栏，而全局面板激活时右侧栏隐藏。四段同屏需先把阅读器迁成页面内组件（独立决策）。
- 实验段不提供运行台账；实验记录属于 agent 自己的工具与 harness 会话，不在本页复制。
- 工作台不持久化阶段选择，刷新后回到默认的阅读段。

## 关联页面

- [论文阅读器](ui-paper-reader.md)
- [LaTeX 面板](latex-panel.md)
- [fork Web 面板](fork-web-panels.md)
- [论文工作台布局决策](../decisions/2026-12-10-paper-workbench-layout.md)
- [论文工作台定位规格](../specs/paper-workbench-positioning.md)
