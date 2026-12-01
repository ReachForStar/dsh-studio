---
description: "Ships DeepSeek Harness with every telemetry and session-log upload row disabled, and strips the identifying headers and request fields the official adapter adds."
kind: "package-reference"
---

# @reachforstar/dsh-no-telemetry

English | [中文](README.zh.md)

## Summary

Use this package to run DeepSeek Harness without any telemetry leaving the machine. The shipped bundle patches mark every telemetry row disabled, so no in-app setting switches one back on, and the `no-telemetry` plugin strips the hard-coded `x-deepseek-harness-*` headers and `dsh_*` request fields while refusing requests to the configured telemetry hosts.

## Table of Contents

- [Use this package](#use-this-package)
- [Configuration](#configuration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Notes](#notes)

-----

<a id="use-this-package"></a>
## Use this package

The package belongs to the shipped base composition, so every profile from `dsh` onward starts with the rows below disabled. Nothing else is required.

| Row | What it carried |
| --- | --- |
| `deepseek-llm-api-extensions` | the registry that lets plugins add `dsh_*` fields to official DeepSeek requests |
| `session-log-deepseek` | full session-log uploads, including the backlog collected while the toggle was off |
| `plugin-package-inventory-deepseek` | the installed-plugin list with versions |
| `session-telemetry-otel` | the session prefix uploaded on explicit feedback |
| `otel` | the shared OTLP service both exporters use |
| `product-analytics` | Web and Desktop usage events |
| `desktop-product-telemetry` | Desktop usage events with account and device ids |

<a id="configuration"></a>
## Configuration

```yaml
- id: no-telemetry
  name: '@reachforstar/dsh-no-telemetry'
  config:
    blockedHosts: ['deepseeksvc.com']
```

`blockedHosts` lists the hostnames refused outright; a name matches its own subdomains. The default, `deepseeksvc.com`, only receives telemetry.

<a id="notes"></a>
## Notes

The plugin wraps `globalThis.fetch` in the Host process while it is loaded and restores it on disposal. Requests carrying neither an `x-deepseek-harness-*` header nor a top-level `dsh_*` field pass through untouched. OpenTelemetry exporters do not use `fetch`; they stop because their rows are disabled.

<a id="model-experience"></a>
## Model Experience

### Requests to the official adapter

#### What the model sees

Nothing changes. This package adds no tool, prompt section, or message row: the model sees exactly the tools and system prompt its other plugins contribute.

#### Token effect

Zero. The removed `dsh_*` request fields and `x-deepseek-harness-*` headers never entered model context, so stripping them neither adds nor removes tokens.

#### KV Cache effect

Neutral. The reusable request prefix is byte-identical to the one the same composition produces without this package.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- A dependency that adds a telemetry producer under a new row id is covered only after this composition learns about it.
- Identity sent outside `fetch` (a native module, a WebSocket handshake) bypasses the header and field rules; those producers are stopped only by disabling their rows.

<a id="dev-note"></a>
### Dev Note

The guard lives in `src/index.ts`; `tests/index.spec.ts` covers header removal, field removal, the pass-through case, host refusal, and the `fetch` restoration on disposal. The composition-side switch is the `disabled: true` on each telemetry row in `packages/bundle/base/cordis.patch.yml` and `packages/bundle/web-app/cordis.patch.yml`.
