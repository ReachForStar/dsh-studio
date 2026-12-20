---
title: 合并上游 0.3.0-rc.4（2026-12-18）
type: query
tags: [合并, 上游同步, 冲突解决, session-format, workflow-ralph]
created: 2026-12-18
updated: 2026-12-18
sources: []
status: active
---

## 问题

上游 `upstream/master` 从 `d87fa15ef2` 推进 73 个提交到 `9e7a095561`（0.3.0-rc.4）。本仓库 `develop` 需要合入，同时保留 fork 自研能力（CUA、SQLite 帧式后端、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、no-telemetry、Web 全量套件修复）。

## 根因

无缺陷。本次是常规上游同步。

## 解法

- 冲突按来源取舍：上游改动采纳，fork 自研保留，生成物（golden、快照、目录清单）重生成。
- 4 个模块头注释冲突（`workspace-files`、`ui-reference`、`ui-sidebar-files`、`fs-sandbox`）保留 fork 侧详细注释，因为 fork 自研能力（`desktopFiles`、`fenceWritableTarget`、`containment`、`matchRanges`、`PathPresenceInjected`）仍在实现中。
- 上游 `0.3.0-rc.3` 删除了 workflow/ralph 系列包（`tool-workflow`、`tool-ralph`、`workflow-ptc`、`experimental-ralph-bundle`）。合并后这些包的 `workspace:*` 引用残留在 `package.json`、`apps/cli/package.json`、`packages/bundle/sdk-preset/package.json`、`packages/bundle/web-app/package.json` 与两个 `xingchen-qiming.patch.yml`，全部删除。
- 根 `package.json` 的 `devDependencies` 出现三个重复键（`dsh-schedule`、`dsh-tool-registry-native`、`dsh-tool-registry-ptc`），来源是上游把声明放在开头、fork 放在末尾；删除末尾重复组。
- 3 个 fork 自研包版本号仍是 `0.3.0-rc.3`（`pi-agent-loop`、`session-format-v4-to-v5`、`session-format-v5-to-v6`），统一升到 `0.3.0-rc.4`。
- 362 个 v6 快照仍含已删除的 `tool:workflow` 系统提示段落，按上游删除后的实际工具集重生成。

## session format 决策

fork 在合并前已是 V6（`966000878e` 引入 V5，`fa2414fc71` 引入 V6），上游是 V4，合并基也是 V4。本次合并**没有**改动 `SESSION_FORMAT_VERSION`。

评估过回退到 V4，结论是不回退：

- V5/V6 承载 fork 自研能力：`assistant/peer-message`、`SessionHeader.backend`、`SessionOrigin` 的 `side`/`rewind`。
- 回退会破坏 `rewind`/`side` 功能与 `backend` 字段；现有 V5/V6 日志在 V4 下无法读取，且无降级路径。
- 回退需要删除两个迁移包、改 4 个非迁移包的引用、重生成 catalog 与持久化文档、重命名或重录 632 个 v5/v6 快照，并调整多个门禁。
- 8 个 V5 之后新增的事件类型（`speculation/*`、`approval/full-access`、`followup/suggestions`、`session/label`、`virtual-model/state`、`tool/batch-summary`、`session/title-llm-usage`、`xingchen/dispatch-progress`）只依赖 `KNOWN_SESSION_EVENT_TYPES`，不依赖 V5/V6 迁移逻辑。

## 涉及模块

- `packages/core/session`、`packages/session/*`
- `packages/workflow/*`、`packages/experimental/ralph-bundle`、`packages/experimental/tool-ralph`（上游删除）
- `apps/cli`、`packages/bundle/*`
- `snapshots/*`

## 复发预防

- 上游删除包时，同步清理所有 `workspace:*` 引用与 preset 插件行。
- 合并后跑 `pnpm install` 与 `pnpm run hygiene`，前者暴露 `workspace:*` 无法解析，后者暴露包清单与依赖问题。
- 根 `package.json` 的重复键用 JSON 解析器检查（`object_pairs_hook`），不靠肉眼。

## 验证

- `pnpm run typecheck`：5 passed
- `pnpm run build`：10 passed
- `pnpm run test`：退出码 0
- `pnpm run hygiene`：全部通过
- `pnpm run doc-sync`：43 passed（首次 `verify-cli-help` 并发抖动，重跑通过）
- `pnpm run test:docs`：22 passed
- `DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci`：通过

## 关联

- 规格：[upstream-merge-2026-12-18.md](../specs/upstream-merge-2026-12-18.md)
- 上一轮：[upstream-merge-2026-12-16.md](upstream-merge-2026-12-16.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
