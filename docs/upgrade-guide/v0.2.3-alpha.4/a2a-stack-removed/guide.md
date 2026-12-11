---
kind: upgrade-guide
description: The A2A stack, its five packages, the deploy/a2a launcher, and the stack:* scripts are removed.
---

# A2A stack removed

English | [中文](guide.zh.md)

## Change

This fork no longer ships Agent-to-Agent support. Removed published packages: `@reachforstar/dsh-a2a`, `@reachforstar/dsh-a2a-host`, `@reachforstar/dsh-a2a-status`, `@reachforstar/dsh-tool-a2a`, and `@reachforstar/dsh-client-ui-a2a-status`. The `deploy/a2a` launcher, the `stack:up`, `stack:down`, and `stack:status` scripts, the `a2a-host`, `a2a-status`, and `ui-a2a-status` composition entries, and the model tools `a2a_peers` and `a2a_send` are gone.

Historical sessions remain readable. `a2a-seat` is a persisted message-source kind; the session reader preserves unknown source kinds rather than rejecting the row.

## Migration

1. Remove `a2a` entries from your `cordis.yml` or bundle patch, including the `peers` config and any `a2a-host`/`a2a-status` client entries.
2. Remove `DSH_A2A_PORT` and `DSH_A2A_API_KEY` from deployment environments.
3. Remove dependencies on the five removed package names from your manifests, then run `pnpm install`.
4. Replace `pnpm run stack:up`, `stack:status`, and `stack:down` with your own process management; `deploy/a2a` no longer exists.
5. Confirm the migration: `rg "dsh-a2a|dsh-tool-a2a|deploy/a2a"` returns nothing in your deployment files, and `pnpm run build` succeeds.
