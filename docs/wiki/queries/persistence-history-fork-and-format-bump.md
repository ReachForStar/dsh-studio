---
title: 持久化确认历史分叉与升代前置（2026-12-02）
type: query
tags: [session, persistence, format, 门禁, 排查]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: draft
---

# 持久化确认历史分叉与升代前置（2026-12-02）

## 问题

`pnpm run verify-persistence-changes` 在 `master` 上报错，阻断 `doc-sync`：

```
forked persistence history for JsonlHeaderLine: 2026-10-03-session-format-v5 and 2026-11-20-side-session-origin
```

## 根因

按 `docs/persistence-changes/*.schema.json` 的根摘要梳理，存在三处「同一前驱被两条记录同时占用」：

| 根 | 前驱 | 分支 A | 分支 B |
| --- | --- | --- | --- |
| `JsonlHeaderLine` | `2026-09-11-initial` | `2026-10-03-session-format-v5` | `2026-11-20-side-session-origin` |
| `SessionHeader` | `2026-09-16-session-format-v4` | `2026-10-03-session-format-v5` | `2026-11-20-side-session-origin` |
| `event:agent/inbox/spliced` | `2026-11-19-cua-input-notices` | `2026-10-28-im-message-source` | `2026-11-23-retain-removed-fork-events` |

fork 的 `v5` 与 `side-session-origin` 记录写在合并上游之前，合并后上游又追加了 `2026-11-23` 等记录；两套记录各自声明同一前驱，形成分叉。`validatePersistenceHistory` 只允许每个 `(前驱, 根)` 有一个后继，因此先报分叉、不会走到「tip 与当前源码比对」这一步。

## 分叉之后还有未确认更改

用当前 `docs/persistence-schema.json` 与全部已提交快照比对（以每个根最近一次出现的快照为基线，属近似口径），约 **67 处类型更改没有任何记录覆盖**，其中 24 处可判 `same-version`、39 处带 `requiresCompatibilityReview`（例如 `event:user/message` 的 `source` 各 kind union 变化、`event:tool/result` 的 `message.role` 类型与 `message.toolCallId` 必填、`event:turn/end` 的 `reason` union 变化）。这些只能由一条承接当前状态的确认记录覆盖。

## 升代前置

用户选择「升代」：把未确认更改按 `version-bump` 记录。工具链对 `version-bump` 的校验要求**该记录自身包含 `SessionHeader.version` 的递增变化**（`validatePersistenceHistory` 的 version-bump 分支）。当前 `packages/core/session/src/types.ts` 的 `SESSION_FORMAT_VERSION` 仍是 `5`，`docs/persistence-schema.json` 记录的也是 v5；因此升代意味着真正发布第 6 代会话格式：

1. `SESSION_FORMAT_VERSION` 5 → 6，`SQLITE_SESSION_FORMAT_VERSION` 跟随；
2. 新增 V5→V6 相邻迁移包与迁移用例（仓库对每代都要求相邻迁移）；
3. 重生成 `docs/persistence-schema.json`、`docs/session-format-catalog*` 与快照夹具；
4. 写升级指南条目并更新 `docs/session-format-status.md`。

这不是「补一条记录」能完成的：不升源码版本，工具会拒绝 `version-bump`；升了版本则必须连带迁移、夹具与文档。两条路径都不能只靠改 `previous` 达成。

## 解法（分两步）

1. **先解分叉**：按合并后的实际沿革重排三处 `previous`（例如让 `side-session-origin` 承接 `2026-11-23-retain-removed-fork-events`，`2026-11-23` 的 `spliced` 承接 fork 分支尾部），使每个 `(前驱, 根)` 唯一；此步只改确认文档的链序，不动源码版本。
2. **再升代或按兼容性确认**：若确实要升代，先完成上面第 6 代实现，再用 `persistence-changes --record <id> --decision version-bump --prose <file>` 生成记录并补齐双语 prose 与配对记录；若维持 v5，则只能对 `same-version` 允许的更改出记录，`requiresCompatibilityReview` 的 39 处必须走版本升级。

## 复发预防

- 合并上游后立即跑 `pnpm run verify-persistence-changes`，不要等到发版前才发现两套记录共用前驱。
- fork 自研事件（`event:side-session-origin`、`event:xingchen/dispatch-progress` 等）应在合并提交里一并登记确认记录，避免与上游记录争夺同一前驱。
- 任何 `version-bump` 都必须伴随真实的 `SessionHeader.version` 递增与相邻迁移包；没有版本变更时只能走 `same-version` 且不得含 review-required 更改。
