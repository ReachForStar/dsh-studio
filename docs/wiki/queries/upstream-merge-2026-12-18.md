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

上游 `upstream/master` 从 0.3.0-rc.3 之后的 master 推进 73 个提交到 0.3.0-rc.4。本仓库 `develop` 需要合入，同时保留 fork 自研能力（CUA、SQLite 帧式后端、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、no-telemetry、Web 全量套件修复）。

## 根因

无缺陷。本次是常规上游同步。

## 解法

- 冲突按来源取舍：上游改动采纳，fork 自研保留，生成物（golden、快照、目录清单）重生成。
- 4 个模块头注释冲突（`workspace-files`、`ui-reference`、`ui-sidebar-files`、`fs-sandbox`）保留 fork 侧详细注释，因为 fork 自研能力（`desktopFiles`、`fenceWritableTarget`、`containment`、`matchRanges`、`PathPresenceInjected`）仍在实现中。
- 上游 `0.3.0-rc.3` 删除了 workflow/ralph 系列包（`tool-workflow`、`tool-ralph`、`workflow-ptc`、`experimental-ralph-bundle`）。合并后这些包的 `workspace:*` 引用残留在 `package.json`、`apps/cli/package.json`、`packages/bundle/sdk-preset/package.json`、`packages/bundle/web-app/package.json` 与两个 `xingchen-qiming.patch.yml`，全部删除。
- 根 `package.json` 的 `devDependencies` 出现三个重复键（`dsh-schedule`、`dsh-tool-registry-native`、`dsh-tool-registry-ptc`），来源是上游把声明放在开头、fork 放在末尾；删除末尾重复组。
- 3 个 fork 自研包版本号仍是 `0.3.0-rc.3`（`pi-agent-loop`、`session-format-v4-to-v5`、`session-format-v5-to-v6`），统一升到 `0.3.0-rc.4`；回退后 `session-format-v4-to-v5` 与 `session-format-v5-to-v6` 已删除。
- 快照按 V4 写入器重录：v5/v6 夹具改名并重录，`tool:workflow` 系统提示段落按上游删除后的实际工具集重生成。

## session format 决策

fork 在合并前已是 V6（2026-10 引入 V5，2026-12-02 引入 V6），上游是 V4，合并基也是 V4。合并后按用户要求**回退到 V4**：

- 保留 fork 增补：`assistant/peer-message`、`SessionHeader.backend`、`SessionOrigin` 的 `side`/`rewind`。这些是 V4 之上的同版本声明放宽，不依赖版本号。
- 删除 `session-format-v4-to-v5` 与 `session-format-v5-to-v6` 两个迁移包，`SESSION_FORMAT_VERSION` 回到 4。
- 删除 V5/V6 的持久化变更记录与 `historical-formats/v4`、`v5` 归档；V4 成为当前代，历史参考收敛到 v0–v3。
- 重生成 catalog、持久化 schema、快照与升级指南；V5/V6 夹具按 V4 重录。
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
