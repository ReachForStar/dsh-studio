---
title: 合并上游 upstream/master（2026-12-09）
type: spec
tags: [upstream-sync, merge, 0.2.3-alpha.4]
created: 2026-12-09
updated: 2026-12-09
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-09）

## 问题陈述

fork（`ReachForStar/dsh-studio`）与上游 `deepseek-ai/deepseek-harness` 自 merge-base（`0.2.3-alpha.3` 发布合并） 起分叉：上游推进 737 个提交（目标为 `0.2.3-alpha.4` 发布合并），fork 有 643 个自研提交（第 6 代会话格式、pi 后端、SSH/SFTP、客户端插件集、发布面清偿）。需要把上游改动合入 fork 并推送 `me` 远程，同时保留全部 fork 自研面。

## 验收标准

- 成功：`work/upstream-merge-1209` 产生一个双亲合并提交，第一亲本为 fork 侧合并前提交，第二亲本为上游 `0.2.3-alpha.4` 发布合并；`git diff --diff-filter=U` 为空；全树无残留 `<<<<<<<` 标记；`git diff --cached --check` 通过。
- 成功：`pnpm install` 成功，`pnpm exec tsc -b tsconfig.host.json` 与 `pnpm run typecheck` 全绿；`pnpm run build:artifacts` 后 `pnpm run build:check` 通过；`pnpm run test:docs` 全绿。
- 成功：受影响包的聚焦测试与文档门禁通过；未覆盖的部分在简报中明确声明。
- 失败样例：恢复 `ci.yml` 或其它 fork 已整体放弃的云 CI 工作流；`git show <ref>:<path> > file` 写文件导致内容被渲染改写；`package.json` 依赖段未按改名映射归一化而出现 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`；把 `snapshots/` 整包取上游导致刚清偿的基线债务回退。
- 失败样例：仅以「冲突清零」作为完成判据，未跑 typecheck 与聚焦测试。

## 设计决策

沿用 [合并上游策略](../decisions/2026-09-upstream-sync.md)：全量合并，冲突按来源取舍——fork 自研内容保留 fork 侧，上游改动取上游侧，双方都改的按双方意图合并；生成物一律取上游后重新生成。本轮沿用 [上一轮记录](../queries/upstream-merge-2026-11-29.md) 的复发预防条款。

## 验证方式

`pnpm install` → `pnpm exec tsc -b tsconfig.host.json` → `pnpm run typecheck` → `pnpm run build:artifacts` + `pnpm run build:check` → `pnpm run test:docs` → 受影响包聚焦测试。环境：Node `24.22.3`。

全量 `pnpm run test` 必须在**调用者默认环境**下通过，不得依赖调用者预先设置 `LC_ALL` 或清除某个变量：断言引用的 Git 诊断文案由调用方显式锁 locale，可注入的宿主环境参数由用例显式传值。失败样例：用例只在 `LC_ALL=C` 下通过，或只在未设 `NoDefaultCurrentDirectoryInExePath` 时通过。

## 关联

- 修复清单：[task-fix-env-tests.md](../../../task_todo/task-fix-env-tests.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
