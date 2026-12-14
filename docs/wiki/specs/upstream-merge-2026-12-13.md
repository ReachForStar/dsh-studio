---
title: 合并上游 upstream/master（2026-12-13，0.3.0-rc.1）
type: spec
tags: [upstream-sync, merge, 0.3.0-rc.1]
created: 2026-12-13
updated: 2026-12-13
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-13，0.3.0-rc.1）

## 问题陈述

fork（`ReachForStar/dsh-studio`）与上游 `deepseek-ai/deepseek-harness` 自上游 `0.2.3-alpha.4` 发布合并（merge-base）起分叉：上游推进 765 个提交，目标为 `0.3.0-rc.1` 发布合并；fork 有 646 个自研提交（第 6 代会话格式、pi 后端、SSH/SFTP、客户端插件集、发布面清偿）。需要把上游改动合入 fork 并推送 `me` 远程，同时保留全部 fork 自研面。

## 验收标准

- 成功：`develop` 产生一个双亲合并提交，第一亲本为 fork 侧合并前提交，第二亲本为上游 `0.3.0-rc.1` 发布合并；`git diff --diff-filter=U` 为空；全树无残留 `<<<<<<<` 标记；`git diff --cached --check` 通过。
- 成功：`pnpm install` 成功，`pnpm exec tsc -b tsconfig.host.json` 与 `pnpm run typecheck` 全绿；`pnpm run build` 通过；`pnpm run test:docs` 全绿。
- 成功：受影响包的聚焦测试通过（会话格式、日志、agent-loop、sandbox、token-meter、客户端设置与文档预览、CUA、exec-host、sdk-minimal/sdk-preset、桌面打包与发布）。
- 失败样例：恢复 fork 已整体放弃的云 CI 工作流及其断言 spec；`package.json` 依赖段未跟随 `environment → exec-host` 改名而出现 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`；把 `vitest.config.ts` 整体取上游导致 fork 的 Excalidraw 样式别名、POSIX 排除与本地超时预算丢失；把 `snapshots/` 整包取上游导致已清偿的快照基线债务回退。
- 失败样例：仅以「冲突清零」作为完成判据，未跑 typecheck、构建与聚焦测试。

## 设计决策

沿用 [合并上游策略](../decisions/2026-09-upstream-sync.md)：全量合并，冲突按来源取舍——fork 自研内容保留 fork 侧，上游改动取上游侧，双方都改的按双方意图合并；生成物一律取上游后重新生成。

本轮新增取舍：

1. **上游删除的能力按删除处理**：`agent-loop` 的声明式 `agents` 启动列表已被上游移除（`agents?: never`），fork 无生产配置依赖它，采用上游版本并删除对应 fork 测试。
2. **`environment → exec-host` 改名整体跟随**：包名、目录、`ctx.execHosts`、`CUA` 平台声明与服务文档一起改名；fork 的 Linux 打包/发布能力保留在 fork 的 `desktop-*` 脚本中。
3. **`SessionOrigin` 的 `rewind` 进入 fork 当前物理行**：fork 写入 V2 物理行，因此 V2 codec 与校验同步接纳 `side` 与 `rewind`。
4. **`SessionProjectionRegistry` 新增 `sessionData` 依赖**：fork 测试在挂载投影注册表前补挂 `MemorySessionDataService` / `PersistedSessionDataService`。

## 验证方式

`pnpm install` → `pnpm exec tsc -b tsconfig.host.json` → `pnpm run typecheck` → `pnpm run build` → `pnpm run test:docs` → `pnpm run doc-sync` → `pnpm run hygiene` → 受影响包聚焦测试 → 全量 `pnpm run test`。

## 关联

- 清单：[task-upstream-merge-2026-12-09.md](../../../task_todo/task-upstream-merge-2026-12-09.md)
- 记录：[合并上游（2026-12-13）](../queries/upstream-merge-2026-12-13.md)、[全量门禁清偿（2026-12-13）](../queries/gate-clearance-2026-12-13.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
