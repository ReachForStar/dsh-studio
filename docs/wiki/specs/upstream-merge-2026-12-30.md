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

- 合并提交有两个父提交，`git status` 无未解决路径，全仓库无冲突标记。
- `pnpm install` 成功，lockfile 与 `package.json` 一致。
- `pnpm run typecheck`、`pnpm run build`、`pnpm run test` 等门禁与测试通过（允许既有环境性跳过）。
- 成功例：`git merge-base --is-ancestor upstream/master HEAD` 为真；推送后 `me/develop` 与 `me/master` 均含本次合并提交。
- 失败例：冲突残留标记、任一门禁红、fork 自研语义丢失、`me` 远端未更新，均算未完成。

## 设计决策

- 沿用 [upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md) 的冲突取舍原则：上游改动采纳，fork 自研保留，双方都改按意图合并；生成物由脚本重生成。
- 合并策略沿用上次：合并提交保留 fork 侧拆分（chore(merge) 系列）。

## 验证方式

- 门禁：typecheck、build、test、test:docs 等按实际变更面选跑，关键路径全量复跑。
- 推送后核对 `me` 远端提交指针。

## 关联

- 上一轮：[upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 任务清单：`task_todo/task-upstream-merge-2026-12-30.md`
