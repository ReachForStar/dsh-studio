---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-02-session-format-v6

English | [中文](2026-12-02-session-format-v6.zh.md)

## Summary

Acknowledges this fork's V5-to-V6 Session-writer transition. The generation adds declarations without removing or renaming any V5 value: header `origin` widens from the literal `subagent` to `subagent | side`, message sources gain producer-owned kinds (`ui-polish`, `a2a-seat`, `memory-notes`, `paper-reader`) and widen the payloads of existing kinds, and `assistant/peer-message` and `session/title-llm-request` messages admit the same widened source union. The header version literal moves from 5 to 6, so this record is a version bump, not a same-version acknowledgement.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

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
## Compatibility

Every row a released V5 writer produced stays readable and keeps its meaning: no event type, field, or source kind was removed or narrowed, so the V5-to-V6 edge copies events and coordinates unchanged and only rewrites the header version literal. Readers older than V6 refuse the literal 6 header during header validation and therefore reject the file before any event is read, which leaves its bytes intact for a newer reader. The edge refuses an unknown non-ignorable event type and a seeded Session whose inherited cut disagrees with its source marker; ignorable unknown events are namespaced under `plugin:` exactly as the V5 edge already did.

<a id="verification"></a>
## Verification

pnpm run verify-session-format-catalog, pnpm run verify-persistence-catalog, pnpm run verify-persistence-formats and pnpm run verify-persistence-changes pass with the writer at version 6; strict restoration of the archived V5 fixtures through the complete V0-to-V6 chain, the unchanged V5 corpus replay, and the JSONL, SQLite, projection-cache and SDK snapshot successors are recorded in the pull request this record accompanies.

<a id="dev-note"></a>
## Dev Note

None.
