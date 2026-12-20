---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-session-origin-rewind

[English](2026-12-03-session-origin-rewind.md) | 中文

## 概述

确认 fork 的 V4 写入器增补与 `rewind` origin。写入器保持上游 V4 头部版本，新增两个头部上的可选 `backend` 字段、`assistant/peer-message` 与 `xingchen/dispatch-progress` 事件根、放宽的消息来源种类，以及 `rewind` origin：撤回消息后接替来源的子会话。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-session-origin-rewind
baseline: false
changes:
  - root: "JsonlHeaderLine"
    previous: "2026-11-23-retain-removed-fork-events"
    after: "7dfccc387a2c38239ca04caa8ae6a58a07fc5698b18bf444fdb4c6c06199f539"
    decision: same-version
  - root: "SessionHeader"
    previous: "2026-11-20-side-session-origin"
    after: "a81c11a7b658194c7074b744a4e0aa8846e4311785be0f956a1f8442f15059bc"
    decision: same-version
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-25-latest-reminder-source"
    after: "aea4f8a3c6de5066627a4a3e778871c1f3ea607e52e765ea81b2c2026c8f3644"
    decision: same-version
  - root: "event:assistant/peer-message"
    previous: "2026-11-23-retain-removed-fork-events"
    after: "668c245e1575004f9dd2292b0a3b215a1681e13e7fcc9b3de55615c64c699587"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "c3f09d2493f334e61872bbcd37e15d5d9f4d21d69347c79cb868cbedee393ab6"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-25-latest-reminder-source"
    after: "6fb3624d8dbe27675097e9cf6eb6e0a2b1744ff8fb984aa95840f9db408e6f85"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "407c5cb2e00210c871b2821ff7ef325fbfd6c2646ddfa6fca30be49d9f1db231"
    decision: same-version
  - root: "event:xingchen/dispatch-progress"
    previous: null
    after: "9474bbb067c7b190f6aef17f0afaa7ca30daeaca1dc9539c040fc8e886fa3b01"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

已有记录仍然有效：`subagent` 和 `side` 含义不变，只有回退插件会在 `parentSession` 指向来源的子会话上写 `rewind`。本版本的读者把这样的子会话当作普通 Session 列出；它指向的来源在回退时被归档。早期版本的格式 v4 校验只接受 `subagent` 和 `side`，会拒绝带该值的头部，因此不会误读子会话；冻结的 v2 头部编解码器看不到该值，v4 编解码器像拆分 `side` 一样把它拆出。`backend` 字段可选，缺少时按默认 `dsh` 循环读取。放宽的来源种类仅用于归属：没有对应生产者的读者保留消息及其 JSON 元数据。

<a id="verification"></a>
## 验证

pnpm exec vitest run packages/session/session-format-v3-to-v4 packages/session/session-persistence-jsonl/tests/jsonl.spec.ts packages/session/session-persistence-sqlite/tests/codec.spec.ts packages/core/session-store/tests/session.spec.ts packages/core/session packages/experimental/client-ui-rewind：v4 往返、jsonl 与 sqlite 头部编解码、Session store 与回退用例通过。

<a id="dev-note"></a>
## 开发备注

无。
