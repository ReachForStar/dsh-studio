---
title: 合并上游 upstream/master（2026-12-16，0.3.0-rc.3）
type: spec
tags: [upstream-sync, merge, 0.3.0-rc.3]
created: 2026-12-16
updated: 2026-12-16
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-16，0.3.0-rc.3）

## 问题陈述

fork（`ReachForStar/dsh-studio`）与上游 `deepseek-ai/deepseek-harness` 自 2026-12-13 合并上游 `0.3.0-rc.1` 起分叉：上游推进 355 个提交到 `0.3.0-rc.3`，fork 有 4 个自研提交（wiki 清零与文档）及全部自研面（pi 后端、SSH/SFTP、ui-polish、excalidraw、双语门禁、桌面打包）。需要把上游改动合入 `develop` 并推送 `me` 远程，同时保留全部 fork 自研修改。

## 验收标准

- 成功：`develop` 产生一个双亲合并提交，第一亲本为 fork 侧合并前提交，第二亲本为 `upstream/master` 当前提交；`git diff --diff-filter=U` 为空；全树无 `<<<<<<<` 残留；`git diff --cached --check` 通过。
- 成功：`pnpm install` 成功；`pnpm exec tsc -b tsconfig.host.json` 与 `pnpm run typecheck` 全绿；`pnpm run build` 通过；`pnpm run test:docs` 通过。
- 成功：受影响包的聚焦测试通过（会话持久化/格式、agent-loop、客户端、SDK、桌面脚本），并完成全量 `pnpm run test` 收集。
- 失败样例：把 `vitest.config.ts` 整体取上游，丢失 fork 的 Excalidraw 样式别名、POSIX 排除或本地超时预算；`tsconfig.base.json` 取上游后丢失手写 `@reachforstar/*` 别名导致 fork 包测试全片 `Cannot find module`；`pnpm-lock.yaml` 手工合并或未 `pnpm install` 重解析；未跑 typecheck 仅以冲突清零声称完成；把 fork 自研功能在冲突中丢成上游版本。

## 设计决策

沿用 [合并上游策略](../decisions/2026-09-upstream-sync.md)：全量合并，冲突按来源取舍——fork 自研内容保留 fork 侧，上游改动取上游侧，双方都改的按双方意图合并；生成物一律取上游后重新生成；重复 `git merge upstream/master --no-commit` 的方式解决，保留双亲合并关系。

## 验证方式

`git fetch upstream` → `git merge upstream/master --no-commit` → 逐冲突取舍 → `pnpm install` → `pnpm exec tsc -b tsconfig.host.json` → `pnpm run typecheck` → `pnpm run build` → `pnpm run test:docs` → 受影响包聚焦测试 → 全量 `pnpm run test`。

## 关联

- 清单：`task_todo/task-upstream-merge-2026-12-16.md`
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 记录：[upstream-merge-2026-12-16.md](../queries/upstream-merge-2026-12-16.md)
- 上一轮：[upstream-merge-2026-12-13.md](../queries/upstream-merge-2026-12-13.md)
