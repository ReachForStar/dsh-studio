---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-03-session-origin-rewind

English | [中文](2026-12-03-session-origin-rewind.zh.md)

## Summary

Acknowledges the fork's V4 Session-writer additions and the `rewind` origin. The writer keeps the upstream V4 header version and adds the optional `backend` field on both headers, the `assistant/peer-message` and `xingchen/dispatch-progress` event roots, widened message source kinds, and the `rewind` origin: a child that takes its source's place after a retracted message.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

Existing records remain valid: `subagent` and `side` keep their meaning, and only the rewind plugin writes `rewind`, on a child whose `parentSession` names the source. A reader of this build lists such a child as an ordinary Session; the source it names is archived by the rewind. An earlier build refuses a header carrying the value, as its format v4 validation admits only `subagent` and `side`, so it cannot misread the child; the frozen v2 header codec never sees the value because the v4 codec splits it off as it splits `side`. The `backend` field is optional, so a header without it loads as the default `dsh` loop. The widened source kinds are attribution-only: a reader without their producers preserves the message and its JSON metadata.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/session/session-format-v3-to-v4 packages/session/session-persistence-jsonl/tests/jsonl.spec.ts packages/session/session-persistence-sqlite/tests/codec.spec.ts packages/core/session-store/tests/session.spec.ts packages/core/session packages/experimental/client-ui-rewind: the v4 round trip, the jsonl and sqlite header codecs, the Session store, and the rewind cases passed.

<a id="dev-note"></a>
## Dev Note

None.
