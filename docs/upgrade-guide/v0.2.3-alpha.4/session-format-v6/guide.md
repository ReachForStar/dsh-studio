---
kind: upgrade-guide
description: "The Session writer now records format version 6, so older readers refuse new Session logs and SQLite stores are rewritten on first write open."
---

# Session format version 6

English | [中文](guide.zh.md)

## Change

Sessions written by this release record format version 6 instead of 5. The generation adds declarations and removes none: the logical header keeps every field and its `origin` may now be `side`, and message sources admit additional producer-owned kinds. A reader that only knows version 5 refuses a version 6 file during header validation, before reading any event, so the stored bytes stay intact.

SQLite stores upgrade on the first write open: each trace header is rewritten from the version 5 literal to 6 in one transaction. Its segments and frames stay byte-identical, and reads keep working before that upgrade because the rows themselves are unchanged.

## Migration

Upgrade every component that reads or writes Sessions together: the CLI or desktop application, any SDK embedding the Session store, and any tool that inspects Session files directly. A mixed set keeps working for reads of format 5, but an updated writer's sessions are unreadable by the older reader.

Nothing else is required for JSONL: a format 5 file is migrated in memory on open and published as a version 6 successor beside the unchanged original when a writer opens it. Point long-lived tooling at the new generation filename, `session.v6.jsonl`, if it resolves files by name.

For a SQLite store, take a backup before the first write open if a downgrade must stay possible: the header rewrite is not reversible by an older binary. The [V5→V6 conversion record](../../../persistence-changes/2026-12-02-session-format-v6.md) owns the compatibility reasoning.
