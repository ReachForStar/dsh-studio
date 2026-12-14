---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-02-session-format-v6

[English](2026-12-02-session-format-v6.md) | 中文

## 概述

确认本 fork 的 V5→V6 会话写入器换代。这一代只增加声明，不删除也不重命名任何 V5 取值：头部 `origin` 从字面量 `subagent` 放宽为 `subagent | side`，消息来源新增产生方自有种类（`ui-polish`、`a2a-seat`、`memory-notes`、`paper-reader`）并放宽既有种类的负载，`assistant/peer-message` 与 `session/title-llm-request` 的消息接受同一套放宽后的来源联合。头部版本字面量由 5 改为 6，因此本记录是升代确认，不是同版本确认。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-02-session-format-v6
baseline: false
changes:
  - root: "JsonlHeaderLine"
    previous: "2026-11-23-retain-removed-fork-events"
    after: "8c15c06d5abd803717c07a2a19483c0c3e72b9b32d40150239e1ea503598c936"
    decision: version-bump
  - root: "SessionHeader"
    previous: "2026-10-03-session-format-v5"
    after: "504f29df25e8ebce5a12a07c862b6c160add2ef8cc9340ac1fc7484d8a7490f2"
    decision: version-bump
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-25-latest-reminder-source"
    after: "78485e76a24e0a31343155ca362f5a46e2dc1b5ff57c5fd931768e44f19b35a0"
    decision: version-bump
  - root: "event:assistant/peer-message"
    previous: "2026-11-23-retain-removed-fork-events"
    after: "1377ab6ba7fc3cbfe4ef2b64c1858a0e9b815d34c1a4247d30a7f99134cc4d44"
    decision: version-bump
  - root: "event:developer/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "ac6dec69c01e52e89703c49b9e633a3029e55aaf8af8177cbc74cfde8f54533a"
    decision: version-bump
  - root: "event:session/title-llm-request"
    previous: "2026-11-25-latest-reminder-source"
    after: "d0619e8aa9b3e7b2237f2b7bddcbbccfd18ef663b03ea7a7fd3fc39cbfb76f4c"
    decision: version-bump
  - root: "event:user/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "46906fb946809dc6cb8befcde7b99072a84d2f36be01d4fda44920c1cdf5f0d6"
    decision: version-bump
```

<a id="compatibility"></a>
## 兼容性

已发布 V5 写入器产生的每一行都保持可读且语义不变：没有删除或收窄任何事件类型、字段与来源种类，所以 V5→V6 边逐字复制事件与坐标，只改写头部版本字面量。早于 V6 的读取器会在头部校验阶段拒绝字面量 6，从而在任何事件被读取之前拒绝该文件，字节因此完整留给更新的读取器。该边会拒绝未知且不可忽略的事件类型，以及继承切点与来源标记不一致的带种子会话；未知的可忽略事件仍按 V5 边的既有做法加上 `plugin:` 命名空间。

<a id="verification"></a>
## 验证

写入器为版本 6 时 `pnpm run verify-session-format-catalog`、`pnpm run verify-persistence-catalog`、`pnpm run verify-persistence-formats` 与 `pnpm run verify-persistence-changes` 全部通过；归档 V5 夹具经完整 V0→V6 链的严格还原、未改动的 V5 语料重放，以及 JSONL、SQLite、投影缓存与 SDK 快照后继，均记录在本记录所附的拉取请求中。

<a id="dev-note"></a>
## 开发备注

无。
