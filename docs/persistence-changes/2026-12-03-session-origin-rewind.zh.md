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
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "7baa7decfe802ef4095655d0ba9206d269db4983fda3937c14c89fcf75539b5b"
    decision: same-version
  - root: "event:assistant/peer-message"
    previous: "2026-11-23-retain-removed-fork-events"
    after: "07e9d7d43e19c8592caaddbfeba5db64ac6a6621e09940f57bae23837136c5fa"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "852bc707b0e833bf115abce71c32918b781e66be8562b641ba5df675eed57781"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "e32889fba4ea52aaec37e7a9a28108f7f0e0458652d316e90463880ee97b4739"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "fb1d8a8ce3bae5303ea8d3088cf364cb072a9b6bf683c4f5464368ec338a9965"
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
