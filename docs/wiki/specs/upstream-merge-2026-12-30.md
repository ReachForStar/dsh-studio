---
title: 合并上游 0.4.1-alpha.1（2026-12-30）
type: spec
tags: [合并, 上游同步, 冲突解决, 0.4.1-alpha.1]
created: 2026-12-30
updated: 2026-12-30
sources: []
status: active
---

## 问题陈述

上游 `upstream/master` 自上次合并（0.4.0-rc.1，merge-base `a27af8b272`）后推进 356 个提交到 `0.4.1-alpha.1`（vendor 升到 cordis 4.3.1-alpha.1，另有 `dsh-v0.4.0-rc.2` 发布）。本仓库 `develop` 保留 fork 自研能力（pi 后端、SQLite 帧式持久化、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、CUA 平台扩展、Web 全量套件修复）。需要把上游改动合入 `develop`，冲突处保留 fork 语义，验证通过后推送 `me/develop` 与 `me/master`。

## 验收标准

- 合并提交 51cecc4911 有两个父提交，`git status` 无未解决路径，全仓库无冲突标记。
- `pnpm install` 成功，lockfile 与 `package.json` 一致。
- `pnpm run typecheck`（run-gates 5 passed）、`pnpm run build`（run-gates 10 passed）全绿；全量 `pnpm run test` 76424 通过，仅剩 `cua-platform.spec` 2 个既有失败（worktree 对比 b504a735 基线同样失败）。
- 成功例：`git merge-base --is-ancestor upstream/master HEAD` 为真；推送后 `me/develop` 与 `me/master` 均含本次合并提交。
- 失败例：冲突残留标记、新增测试失败、fork 自研语义丢失、`me` 远端未更新，均算未完成。

## 设计决策

- 沿用 [upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md) 的冲突取舍原则：上游改动采纳，fork 自研保留，双方都改按意图合并；生成物由脚本重生成。
- 上游写 API 重构（`expected` 参数并入 `FsWriteOptions` options 对象，含 `createMode`）为跨包语义：fork 的 `workspaceFiles.write/writeBytes`、fs-sftp、SSH helper、各测试调用点全部适配，`createMode` 取 `0o644` 惯例。
- 上游 workspace-files 重构为只读宿主路由（`readFileBytes` 按 hostId 分块读），fork 的 `write/writeBytes/delete` Remote 方法与 `WorkspaceFileWriteGuard` 保留在同一类上，写分派经 `writeOpsOf`（local 走 `ctx.fs`，远端走 `remote.files`）。
- 上游 RPC 二进制载体改 Blob（`RemoteDecoded`）：fork 自研预览体（Docx/Pptx）经新增 `useBlobBytes` hook 异步解码，媒体体（Image/Video）类型改 Blob，`StatsFloat`/`Slider` 的圆端条按上游规范写 `999px` + `corner-shape: round`。
- 上游 preset 体系引入 `availability`（legacy/hidden）而 fork 需要 `backend`（pi 后端）与三个自研预设：registry 定义融合两字段，`cordis/xingchen-qiming/pi` 预设与词典键保留，`defaultId` 断言按 fork 语义取 `standard`。
- lint (staged) 的 unused oxlint-disable 是上游演进与本机 oxlint 1.81 判定差异：125 处失效指令按 lint 输出批量移除，不削弱规则本身。

## 验证方式

- 门禁：typecheck、build、test、test:docs 等按实际变更面选跑，关键路径全量复跑。
- 推送后核对 `me` 远端提交指针。

## 关联

- 上一轮：[upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 任务清单：`task_todo/task-upstream-merge-2026-12-30.md`
