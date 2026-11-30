---
kind: upgrade-guide
description: "Client packages now publish their browser entry at `/client`; the package root no longer exports components, and the renamed tool packages replace `tool-executor-*`."
---

# Client entries moved to `/client` and tool packages were renamed

English | [中文](guide.zh.md)

## Change

Three surfaces changed in this release, and each one breaks a consumer that still names the old spelling.

**Client entry subpath.** A `@deepseek-ai/dsh-client-ui-*` package now publishes its browser components under `<package>/client`. The package root keeps the Host face only, so `import { Button } from '@deepseek-ai/dsh-client-ui-primitives'` no longer resolves to a React component. Slot contracts, hooks, and localized copy follow the same split. The same applies to `dsh-client-ui-slots`, `dsh-client-ui-dockkit`, and every `dsh-client-ui-*` package.

**Tool package names.** `@deepseek-ai/dsh-tool-executor-native` is now `@deepseek-ai/dsh-tool-registry-native`, and `@deepseek-ai/dsh-tool-executor-ptc` is now `@deepseek-ai/dsh-tool-registry-ptc`. No compatibility alias ships: a `cordis.yml` or preset that names the old package fails to load with a missing-module error.

**Tool and filesystem service API.** `ToolsService.schemas()` was removed in favour of `getAll()`, which returns the full definitions rather than their schemas. `ctx.fs.writeBytes()` takes its bytes as `data` (previously `content`) and rejects payloads above 8 MiB with `FS_UNSUPPORTED_BINARY_WRITE` when the provider cannot store bytes.

Affected: any plugin or profile that imports client components from a package root, any composition naming `tool-executor-*`, any tool registry consumer calling `schemas()`, and any filesystem caller passing `content` to `writeBytes`.

## Migration

1. Add `/client` to every browser-side import: `@deepseek-ai/dsh-client-ui-primitives/client`. Keep root imports only for the Host face and for type-only contracts that the package documents there.
2. Rename `dsh-tool-executor-native` to `dsh-tool-registry-native` and `dsh-tool-executor-ptc` to `dsh-tool-registry-ptc` in `cordis.yml`, in `cordis.patch.yml`, and in every preset that lists them.
3. Replace `ctx.tools.schemas()` with `ctx.tools.getAll()` and read `definition.name`, `definition.description`, and `definition.parameters` from each entry.
4. Rename the `writeBytes` argument to `data`, and handle `FS_UNSUPPORTED_BINARY_WRITE` where the provider may not store bytes.
5. Run `pnpm run typecheck`; every remaining root-level client import reports the missing export rather than failing at runtime.
