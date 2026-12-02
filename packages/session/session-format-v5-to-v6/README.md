---
description: "Complete V5-to-V6 Session conversion and native admission: unchanged rows, widened declarations, and refusal."
kind: "package-reference"
---

# @deepseek-ai/dsh-session-format-v5-to-v6

English | [中文](README.zh.md)

## Summary

Restore supported released V5 Sessions as V6 without rewriting their stored generation. This edge changes no event, payload, or coordinate: the V6 generation widened declarations, so every row a V5 writer produced is already a valid V6 row. The conversion promotes the header version literal and validates the target generation; persistence owns file reads and successor publication.

## Table of Contents

- [Use this package](#use-this-package)
- [V5-to-V6 specification](#specification)
  - [Header and physical framing](#header-and-framing)
  - [Event identity](#event-identity)
  - [Reference remapping and inheritance](#sequence-references)
  - [Source audit and refusal](#source-audit)
- [Native V6 admission](#native-admission)
- [Prerequisites](#prerequisites)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The package declares `dsh.sessionFormatMigration` with `from: 5`, `to: 6`, its migration, both codecs, the target header validator, and the target restorer. The [Session format catalog](../session-format-catalog/README.md) imports those declarations directly, so historical readability never depends on a mounted plugin.

```ts ignore-check
import { createSessionFormatV5ToV6 } from '@deepseek-ai/dsh-session-format-v5-to-v6'
import { sessionFormatCatalog } from '@deepseek-ai/dsh-session-format-catalog'

const restore = sessionFormatCatalog.createRestore(header, { recovery: 'strict', validation: 'current' })
```

<a id="specification"></a>
## V5-to-V6 specification

<a id="header-and-framing"></a>
### Header and physical framing

`SessionHeader.version` and `JsonlHeaderLine.version` resolve to the literal 6 in this generation. `migrateHeader` validates the source header with the released V5 validator and returns the same fields with `version: 6`; nothing else moves. Both headers keep their optional `origin` (`subagent` or `side`) and optional `backend` (`pi` or `dsh`).

The header schema admits `origin: "side"`, which released V5 writers already produced. Physical framing is unchanged, so [the V6 codec](src/codec.ts) presents a version-6 row to the released V5 codec and restores the literal on the way out. A file whose physical header names any other generation is refused before its body decodes.

<a id="event-identity"></a>
### Event identity

No event type, field, or payload member was removed or narrowed between the generations. The V5→V6 stage therefore copies each source event unchanged, keeps its sequence number, and refuses the two cases a released V5 reader could not have produced:

- a non-ignorable event type outside the released V5 vocabulary (see `RELEASED_V5_EVENT_TYPES`, frozen from the archived [V5 format reference](../../../docs/persistence-changes/historical-formats/v5.md));
- a `session-log-deepseek/delivery-accepted` marker whose coordinates disagree with its own payload.

Unknown ignorable events stay opaque under the `plugin:` namespace, exactly as the V5 edge already namespaced them, so an experimental producer's record survives the promotion without being interpreted.

The declarations this generation widened — producer-owned message-source kinds (`ui-polish`, `a2a-seat`, `memory-notes`, `paper-reader`), the payload members of existing source kinds, the `origin` union, and the widened message unions of `assistant/peer-message` and `session/title-llm-request` — need no conversion: a V5 row never carries a variant the target refuses.

<a id="sequence-references"></a>
### Reference remapping and inheritance

Sequence numbers and `sourceEventSeqs` references carry over unchanged because the conversion inserts and drops nothing. `headerInheritedEventCount` is 0 for an unseeded Session. A seeded Session keeps its own end-seed marker position as the inherited cut; the stage returns that cut, and refuses a source whose declared inherited count disagrees with the marker it found.

<a id="source-audit"></a>
### Source audit and refusal

The V5 vocabulary in [extension-identities.ts](src/extension-identities.ts) is the archived V5 root inventory and does not follow the installed writer, so a later event addition cannot silently widen what this edge reads. A V5 artifact that needs parent catalog completion, interrupted-turn repair, or tool-result lifting is not rewritten here: those belong to the V3→V4 and V4→V5 edges, which run first in the chain.

<a id="native-admission"></a>
## Native V6 admission

`assertReleasedV6Header`, `restoreReleasedV6Artifact`, and `assertReleasedV6Relationships` apply the V6 generation rules to native rows: header fields and version literal, message-source attribution, retired syntax, system-message attachment fields, developer changes with deferred tool schemas, first-class tool-role results, fork-result payloads, and lifecycle, compaction, tool, retry, title, command, catalog, and delivery relationships. Ignorable developer payloads stay deferred to catalog completion.

<a id="prerequisites"></a>
## Prerequisites

The edge depends on `dsh-session-format`, `dsh-session-format-v3-to-v4` (shared released implementation) and `dsh-session-format-v4-to-v5` (released V5 codec and header validator). It binds no external child evidence: unlike the two earlier edges, it needs no parent catalog completion.


<a id="dev-note"></a>
## Dev Note

None.

-----

<a id="model-experience"></a>
## Model Experience

### Historical restoration

#### What the model sees

Historical requests retain their recorded messages and model configuration. The [identity stage](src/migration.ts) copies every event, so `session/end-seed` markers, message payloads, and tool results reach the model exactly as the V5 recording held them; the promotion changes only the header version literal.

#### Token effect

The conversion changes no request text or token-bearing data.

#### KV Cache effect

The edge preserves the recorded request prefix. Provider cache availability and eviction remain outside this library.

## Known Limitations and Deferred Work

- **Widened declarations are not downgraded** — a Session that uses a V6-only source kind or a `side` origin cannot be read by a V5-only reader; the file stays intact for a newer reader.
- **No repair in this edge** — interrupted-turn closure, tool-result lifting, and parent catalog completion belong to the earlier edges, which run first. A V5 artifact needing them is handled there, not here.
- **Opaque records stay opaque** — an unknown ignorable event is namespaced under `plugin:` and carried forward without interpretation; a consumer must understand the payload before using it.
- **Inherited cut comes from the source** — a seeded Session keeps its own end-seed marker; this edge cannot reconstruct a cut the source did not record.
