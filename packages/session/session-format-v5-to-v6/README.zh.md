---
description: "完整的 V5→V6 会话转换与原生准入：不改变行、放宽声明与拒绝规则。"
kind: "package-reference"
---

# @deepseek-ai/dsh-session-format-v5-to-v6

[English](README.md) | 中文

## 概述

把受支持的已发布 V5 会话还原成 V6，且不重写已有的存储代际。该边不改动任何事件、负载或坐标：V6 这一代放宽了声明，因此 V5 写入器产生的每一行同时是合法的 V6 行。转换只提升头部版本字面量并校验目标代际；文件读取与后继发布由持久化层负责。

## 目录

- [使用本包](#use-this-package)
- [V5→V6 规范](#specification)
  - [头部与物理分帧](#header-and-framing)
  - [事件等价](#event-identity)
  - [引用重映射与继承](#sequence-references)
  - [来源审查与拒绝](#source-audit)
- [原生 V6 准入](#native-admission)
- [前置条件](#prerequisites)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

本包声明 `dsh.sessionFormatMigration`：`from: 5`、`to: 6`、迁移、两端编解码器、目标头部校验器与目标还原器。[会话格式目录](../session-format-catalog/README.zh.md) 直接引入这些声明，历史可读性不依赖任何已挂载插件。

```ts ignore-check
import { createSessionFormatV5ToV6 } from '@deepseek-ai/dsh-session-format-v5-to-v6'
import { sessionFormatCatalog } from '@deepseek-ai/dsh-session-format-catalog'

const restore = sessionFormatCatalog.createRestore(header, { recovery: 'strict', validation: 'current' })
```

<a id="specification"></a>
## V5→V6 规范

<a id="header-and-framing"></a>
### 头部与物理分帧

这一代把 `SessionHeader.version` 与 `JsonlHeaderLine.version` 定为字面量 6。`migrateHeader` 先用已发布的 V5 校验器校验来源头部，再返回同一组字段并把 `version` 改为 6；其余字段不动。两个头部继续带可选 `origin`（`subagent` 或 `side`）与可选 `backend`（`pi` 或 `dsh`）。

头部 schema 接受 `origin: "side"`，而已发布 V5 写入器本来就会写它。物理分帧不变，因此 [V6 编解码器](src/codec.ts) 把版本 6 的行交给已发布的 V5 编解码器处理，再在出口写回版本字面量。物理头部声明任何其他代际的文件都会在正文解码前被拒绝。

<a id="event-identity"></a>
### 事件等价

两代之间没有删除或收窄任何事件类型、字段或负载成员。V5→V6 阶段因此逐字复制来源事件、保留序号，只拒绝两种情况（已发布 V5 读取器不可能产生它们）：

- 非可忽略的事件类型不在已发布 V5 词表内（见 `RELEASED_V5_EVENT_TYPES`，取自归档的 [V5 格式参考](../../../docs/persistence-changes/historical-formats/v5.zh.md)）；
- `session-log-deepseek/delivery-accepted` 标记的坐标与自身负载不符。

未知的可忽略事件仍按 V5 边的既有做法加上 `plugin:` 命名空间保持不透明，实验性产生方的记录因此能在升级中存活而不被解释。

这一代放宽的声明——产生方自有消息来源种类（`ui-polish`、`a2a-seat`、`memory-notes`、`paper-reader`）、既有来源种类的负载成员、`origin` 联合，以及 `assistant/peer-message` 与 `session/title-llm-request` 的消息联合——不需要转换：V5 的行不会携带目标拒绝的变体。

<a id="sequence-references"></a>
### 引用重映射与继承

因为转换既不插入也不丢弃事件，序号与 `sourceEventSeqs` 引用原样保留。未带种子的会话 `headerInheritedEventCount` 为 0；带种子的会话用自身的 end-seed 标记位置作为继承切点，阶段返回该切点，并在来源声明的继承数与实际找到的标记不一致时拒绝。

<a id="source-audit"></a>
### 来源审查与拒绝

[extension-identities.ts](src/extension-identities.ts) 里的 V5 词表取自归档的 V5 根清单，不会跟随已安装的写入器变动，因此后续新增的事件不会静默扩大本边可读的范围。需要补齐父级目录、修复被中断回合或提升工具结果的 V5 工件不在本边重写：那些属于 V3→V4 与 V4→V5 边，在链条中先执行。

<a id="native-admission"></a>
## 原生 V6 准入

`assertReleasedV6Header`、`restoreReleasedV6Artifact` 与 `assertReleasedV6Relationships` 对原生行套用 V6 代际规则：头部字段与版本字面量、消息来源归属、退役语法、系统消息附件字段、带延迟工具 schema 的开发者变更、一等工具结果消息、fork 结果负载，以及生命周期、压缩、工具、重试、标题、命令、目录与投递关系。可忽略的开发者负载仍延后到目录完成后才解释。

<a id="prerequisites"></a>
## 前置条件

本边依赖 `dsh-session-format`、`dsh-session-format-v3-to-v4`（共享的已发布实现）与 `dsh-session-format-v4-to-v5`（已发布的 V5 编解码器与头部校验器）。它不绑定任何外部子会话证据：与更早两条边不同，本边不需要补齐父级目录。

<a id="dev-note"></a>
## 开发备注

无。

-----

<a id="model-experience"></a>
## 模型体验

### 历史还原

#### 模型看到什么

历史请求保留其记录的消息与模型配置。[同一性阶段](src/migration.ts)逐字复制每个事件，`session/end-seed` 标记、消息负载与工具结果都按 V5 录制原样到达模型；升级只改变头部版本字面量。

#### Token 影响

转换不改变任何请求文本或与 token 相关的数据。

#### KV 缓存影响

该边保留已记录的请求前缀。提供方的缓存可用性与淘汰不在本库范围内。

## 已知限制与推迟的工作

- **放宽的声明不可降级**：使用 V6 专有来源种类或 `side` 的会话不能被只认识 V5 的读取器读取；文件对更新的读取器保持完整。
- **本边不做修复**：补齐被中断回合、提升工具结果与父级目录完成属于更早的边，它们在链条中先执行。需要这些修复的 V5 工件在那里处理。
- **不透明记录保持不透明**：未知的可忽略事件加上 `plugin:` 命名空间原样携带，不作解释；使用方必须先理解负载。
- **继承切点来自来源**：带种子的会话保留自身的 end-seed 标记；本边无法重建来源未记录的切点。
