---
description: "让 DeepSeek Harness 出厂即禁用全部遥测与会话日志上传插件行，并剥离官方适配器硬编码的标识请求头与请求字段。"
kind: "package-reference"
---

# @reachforstar/dsh-no-telemetry

[English](README.md) | 中文

## 概述

这个包让 DeepSeek Harness 在完全不外发遥测的情况下运行。随附的组合补丁把每个遥测行标记为禁用，应用内任何设置都无法重新打开；`no-telemetry` 插件再剥离硬编码的 `x-deepseek-harness-*` 请求头与 `dsh_*` 请求字段，并拒绝发往所配置遥测主机的请求。

## 目录

- [使用本包](#use-this-package)
- [配置](#configuration)
- [模型体验](#model-experience)
- [已知限制与待办](#known-limitations-and-deferred-work)
- [说明](#notes)

-----

<a id="use-this-package"></a>
## 使用本包

本包随基础组合出厂，因此从 `dsh` 起的每个剖面默认就带着下列插件行处于禁用状态，无需额外操作。

| 插件行 | 原本负责的内容 |
| --- | --- |
| `deepseek-llm-api-extensions` | 允许插件给官方 DeepSeek 请求追加 `dsh_*` 字段的注册表 |
| `session-log-deepseek` | 完整会话日志上传，包含开关关闭期间积压的部分 |
| `plugin-package-inventory-deepseek` | 已安装插件与版本清单 |
| `session-telemetry-otel` | 用户主动反馈时上传的会话前缀 |
| `otel` | 两个导出器共用的 OTLP 服务 |
| `product-analytics` | Web 与 Desktop 使用事件 |
| `desktop-product-telemetry` | 携带账号与设备标识的 Desktop 使用事件 |

<a id="configuration"></a>
## 配置

```yaml
- id: no-telemetry
  name: '@reachforstar/dsh-no-telemetry'
  config:
    blockedHosts: ['deepseeksvc.com']
```

`blockedHosts` 列出直接拒绝的主机名，同名子域一并拒绝。默认的 `deepseeksvc.com` 只承载遥测。

<a id="notes"></a>
## 说明

插件加载期间包裹 Host 进程的 `globalThis.fetch`，卸载时还原。既不携带 `x-deepseek-harness-*` 请求头、也没有顶层 `dsh_*` 字段的请求原样通过。OpenTelemetry 导出器不走 `fetch`，它们因对应插件行被禁用而停止。

<a id="model-experience"></a>
## 模型体验

### 发往官方适配器的请求

#### What the model sees

没有任何变化。本包不新增工具、系统提示段或消息行：模型看到的就是其余插件贡献的工具与系统提示。

#### Token effect

零。被移除的 `dsh_*` 请求字段与 `x-deepseek-harness-*` 请求头从未进入模型上下文，剥离它们既不增加也不减少 token。

#### KV Cache effect

中性。可复用的请求前缀与同一组合不启用本包时逐字节一致。

## 已知限制与待办

<a id="known-limitations-and-deferred-work"></a>

- 若某个依赖以新的插件行 id 新增遥测生产者，要等这套组合认知到它之后才被禁用。
- 不经 `fetch` 外发身份信息（原生模块、WebSocket 握手）会绕过请求头与字段规则，这类生产者只能靠禁用其插件行停止。

<a id="dev-note"></a>
### 开发备注

守卫实现在 `src/index.ts`；`tests/index.spec.ts` 覆盖请求头剥离、字段剥离、原样通过、主机拒绝，以及卸载时还原 `fetch`。组合侧的开关是 `packages/bundle/base/cordis.patch.yml` 与 `packages/bundle/web-app/cordis.patch.yml` 中每个遥测行的 `disabled: true`。
