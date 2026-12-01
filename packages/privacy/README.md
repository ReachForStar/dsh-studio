---
description: "Package map for the fork's privacy additions: the telemetry guard the shipped bundles mount."
kind: "package-group"
---

# privacy/ — privacy additions

English | [中文](README.zh.md)

## Summary

The `privacy/` group holds fork additions that keep data on the machine instead of sending it upstream. It owns no shared service or event API, so no subsystem page covers it: the single package README carries the request-guard contract.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role |
|---|---|
| [`no-telemetry/`](no-telemetry/README.md) | Disables every shipped telemetry and session-log upload row, strips the identifying headers and request fields, and refuses requests to the telemetry hosts |

-----

<a id="related-documentation"></a>
## Related documentation

- [Root package map](../README.md) — where `privacy/` sits among all package groups.
- [Generated configuration catalog](../../docs/config-catalog.md) — the plugin configuration index this group forms part of.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The shipped bundles mark the telemetry rows disabled themselves; an in-app setting cannot switch one back on.

</details>
