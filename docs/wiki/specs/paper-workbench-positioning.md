---
title: 论文工作台定位：阅读 → 实验 → 写作全流程
type: spec
tags: [定位, 论文工作台, 阅读, 实验, 写作, latex, 待审阅]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 论文工作台定位：阅读 → 实验 → 写作全流程

## 问题陈述

本仓库（`ReachForStar/dsh-studio`）当前对外叙述是「官方 DeepSeek Harness 的定制分支」，卖点为星域多智能体、A2A 网关、Pi 后端、Web GUI 打磨与白板工具（`README.md` 第 11 行、`README.zh.md` 对应段落）。产品定位改为**论文工作台**：在同一会话内完成「读论文 → 跑实验 → 写论文」的全流程。

现状盘点（已核对源码与 wiki）：

| 阶段 | 现状 | 证据 |
| --- | --- | --- |
| 阅读 | 已有。`ui-paper-reader` 是右侧栏页：PDF.js 原排版渲染、选中高亮与笔记、提问填入会话草稿、选区/全文翻译（模型可选） | [论文阅读器](../entities/ui-paper-reader.md) |
| 实验 | **空白**。通用能力只有后台任务（`jobs`）、终端（`terminal`）、SSH/SFTP 远端工作区与 `workflow`；没有实验运行入口、台账、日志/曲线/产物视图，也没有「实验产物 → 论文图」的联动 | `packages/jobs`、`packages/terminal`、`packages/remote/ssh`、`packages/workflow` |
| 写作 | 已有。`ui-polish` 的 LaTeX 面板是顶部标签环页：项目发现、文件树、就地编辑、xelatex + bibtex 镜像编译、PDF 预览、项目字体与 `tlmgr`、AI 写作助手、工作区图片补齐 | [LaTeX 面板](../entities/latex-panel.md) |

三段当前分属两套注册面：阅读器走 `sidebarRightTabs.register`（`kind: 'paperReader'`，右侧栏），LaTeX 走 `conversation.view` 槽（顶部标签环，`order: 27`，与 Git 20、画布 25、SSH 30 并列，见 `packages/client/ui-polish/src/client/index.ts`）。两段之间没有互相跳转，实验段没有任何产品表面。

定位变化需要同时解决三个问题：叙事（README、用户指南、首页仍以框架定制为主）、入口（三段如何在同一会话里按流程组织）、能力（实验段从零建设，范围待定）。

## 验收标准

以下每条给出成功与失败边界例子；依赖未决选择的条目在决策页拍板后细化。

1. **定位一致**：`README.md`、`README.zh.md` 首段与用户指南入口（`docs/user/index.md`、`docs/user/index.zh.md`）以「论文工作台：读论文 → 跑实验 → 写论文」为首要叙述。
   - 成功：首次阅读者在首屏三句内能说出产品用途是论文工作台。
   - 失败：首段仍以「官方定制分支 + 星域/A2A」开场；或为改叙述删除了既有定制说明。
2. **五段独立子界面**：左侧导航有「论文工作台」一级入口，打开全局面板后顶部五个标签分别打开阅读、实验、写作、版本、绘图的整屏子界面，写作、版本与绘图跟随当前会话所展示的工作区。
   - 成功：从左侧入口打开工作台，默认显示阅读子界面；切换标签后每次只有一个子界面占满内容区，其余保持挂载；阅读子界面显示阅读器页面，实验子界面显示当前会话正文与 composer，写作、版本与绘图的读写发生在当前工作区。
   - 失败：入口只在某个会话里出现；任一子界面需要离开工作台才能看到内容；切换标签导致阅读器重新拉取书库或会话重放；写作、版本或绘图落到宿主 cwd；实验子界面打开独立运行面板而不是会话。
3. **阅读段不回归**：上传 PDF、原排版渲染、选中高亮/笔记、提问填草稿、选区与全文翻译（含模型选择器）保持可用；既有 14 个 spec / 197 项测试继续通过。
4. **写作段不回归**：LaTeX 项目发现、编辑、xelatex + bibtex 编译（含工作区图片补齐）、PDF 预览、AI 写作保持可用；`ui-polish` 现有测试继续通过。
5. **实验即 harness 会话**（2026-12-10 用户确认）。
   - 工作台不提供独立的运行面板、命令启动器或产物台账；实验由 agent 在会话中执行，产物写在工作区。
   - 工作台的实验格就地渲染当前 harness 会话正文（公开的 `conversation.content` Factory），不复制运行记录。
   - 成功：实验格显示当前会话的 transcript 与 composer，输入直接进入该会话。
   - 失败：工作台另起一套运行记录；或实验子界面只是「回到会话」的按钮，各阶段不能在同一页面内切换。
6. **文案与品牌合规**：新增界面文案全部走 locale（8 语言）；子产品命名不得直接使用「DeepSeek Harness」商标（`BRAND_GUIDELINES.zh.md` 要求使用「DSH」缩写或自有名）。

## 设计决策

壳位置与首版布局见 [论文工作台的壳位置与实验段范围（2026-12-10）](../decisions/2026-12-10-paper-workbench-scope.md) 与 [论文工作台布局（已取代）](../decisions/2026-12-10-paper-workbench-layout.md)。子界面的接缝选择见 [论文工作台子界面：槽座位与 Factory 复用](../decisions/2026-12-10-paper-workbench-sub-interfaces.md)：实验子界面渲染公开的 `conversation.content` Factory，阅读子界面由 `ui-paper-reader` 注册到 `paper.workbench.read`，绘图子界面直接渲染本包的 `ExcalidrawPanel`。

## 验证方式

- 文档类：`pnpm run test:docs`、`pnpm run doc-sync`（涉及 README/指南时）、`verify-translation-pairing`。
- 代码类：`pnpm run typecheck`、`pnpm run lint`、`pnpm run duplication`、`pnpm run build:artifacts`、`pnpm run build:check`。
- 新包按 [fork 自研包的门禁红项清单](../queries/fork-gate-debt.md) 的接线清单登记（`verify-client-packages`、`verify-export-jsdoc`、`verify-client-ui-i18n`、`verify-locale-metadata`、`verify-client-route-resolution`、`verify-package-readme-*`、`verify-product-use`、`verify-package-dependencies`）。
- 实验段：真实执行本机脚本的端到端用例（禁止 mock 与假日志）；SSH 远端场景另立用例。
- 手工复现：`pnpm dsh web` 下按验收标准逐条走查三段入口与工作区跟随。

## 关联

- 清单：`task_todo/task-paper-workbench-positioning.md`
- 决策备选：[论文工作台的壳位置与实验段范围（2026-12-10）](../decisions/2026-12-10-paper-workbench-scope.md)
- 子界面决策：[论文工作台子界面：槽座位与 Factory 复用（2026-12-10）](../decisions/2026-12-10-paper-workbench-sub-interfaces.md)
- 实现：[论文工作台](../entities/paper-workbench.md)
- 相关页面：[论文阅读器](../entities/ui-paper-reader.md)、[LaTeX 面板](../entities/latex-panel.md)、[fork Web 面板](../entities/fork-web-panels.md)、[fork 自研包的门禁红项清单](../queries/fork-gate-debt.md)
