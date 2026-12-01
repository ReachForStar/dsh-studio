---
description: "使用面向模型的 Excalidraw 白板工具读取、编辑、整理、扩展并导出 Web 画布显示的工作区图形。"
kind: "package-reference"
---

# @reachforstar/dsh-tool-excalidraw

[English](README.md) | 中文

## 概述

Agent 需要查看或改动 Web 画布显示的图形时使用本包：默认白板、它旁边的命名图形、图形内的元素与布局、嵌入图片，以及导出的 SVG 或 PNG 文件。所有工具把场景与输出路径限制在所属工作区内，并返回有界摘要，避免无界场景数据进入结果。

## 目录

- [使用本包](#use-this-package)
- [图形与文件](#drawings-and-files)
- [工具面](#tool-surface)
- [安全](#security)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

把这些工具挂载到会话归属已知工作区的 agent preset。

### 何时选择

模型与 Web 画布需要编辑同一块工作区白板时选择本包：画示意图、给已有图形加注、放置图片、整理选区或导出结果。没有 Workspace 注册表，或调用需要在没有 Chrome/Chromium 的宿主上渲染 SVG/PNG 时不应选择。

### 最小配置

```yaml
- id: tool-excalidraw
  name: '@reachforstar/dsh-tool-excalidraw'
```

可选字段 `chromePath` 指定用于 SVG、PNG 与截图渲染的 Chrome/Chromium 可执行文件；省略时按平台常见位置探测。精确的模型可见 schema 以生成的[工具目录](../../../docs/tool-catalog.zh.md#reachforstardsh-tool-excalidraw)为准。

工具从调用 agent 的会话推导目标工作区：会话归属已知工作区时使用该工作区路径，否则使用会话 cwd；两者皆无的调用被拒绝，错误码为 `EXCALIDRAW_NO_WORKSPACE`。

-----

<a id="drawings-and-files"></a>
## 图形与文件

默认图形是 `<workspace>/.dsh/excalidraw/scene.json`（`SCENE_RELATIVE`），正是 Web 画布标签页经 `@reachforstar/dsh-client-ui-polish` 的 `/scene` 路由渲染的文件。命名图形放在它旁边：`<workspace>/.dsh/excalidraw/drawings/<id>.json`，因此模型与画布对每个图形编辑同一份持久文件。

场景是 Excalidraw 持久化的对象：`elements`、`appState`，以及可选的 `files`（按文件 id 存放的嵌入图片二进制）。图形 id 为 1–64 位字母、数字、`-` 或 `_`，并以字母或数字开头；Windows 设备保留名与路径分隔符被拒绝。

| 边界 | 值 |
| --- | --- |
| `excalidraw_read` 完整 JSON 回显 | 128 KB（按 UTF-8 字节） |
| `excalidraw_draw` / `excalidraw_element_create` 每次调用元素数 | 256 |
| 画布描述 | 300 个元素或 64 KB，超出截断 |
| 嵌入图片 | 每个文件 10 MiB；png、jpeg、gif、webp、svg |
| 截图 | 仅 PNG，写入上限 16 MiB |
| 调用方路径 | 越出工作区即拒绝 |

默认路径随图形 id 变化：默认图形导出到 `.dsh/excalidraw/export.svg`、`.dsh/excalidraw/export.png` 与 `.dsh/excalidraw/export.excalidraw`，截图到 `.dsh/excalidraw/screenshot.png`；命名图形使用 `.dsh/excalidraw/exports/<id>.<ext>` 与 `.dsh/excalidraw/screenshots/<id>.png`。

-----

<a id="tool-surface"></a>
## 工具面

共 17 个工具，全部以 `excalidraw_` 为前缀：

| 分组 | 工具 |
| --- | --- |
| 场景 | `excalidraw_read`、`excalidraw_write`、`excalidraw_draw`、`excalidraw_import`、`excalidraw_export` |
| 图形 | `excalidraw_create_drawing`、`excalidraw_get_drawing`、`excalidraw_update_drawing`、`excalidraw_delete_drawing`、`excalidraw_list_drawings` |
| 元素 | `excalidraw_element_create`、`excalidraw_element_get`、`excalidraw_element_update`、`excalidraw_element_delete` |
| 布局 | `excalidraw_layout`——对齐、分布、分组、解组、锁定、解锁、复制 |
| 媒体 | `excalidraw_add_image`、`excalidraw_screenshot` |

每个图形类工具接受可选 `drawing` 参数；省略即作用于默认图形。写类结果带一个有界 `previewSvg`（渲染後超过 64 KB 时省略），供 Web 画布卡片显示缩略图而不传输整份场景。

`excalidraw_export` 写出 SVG、PNG 或原生 `.excalidraw` 文档。SVG 与 PNG 在本机无头 Chrome 中运行 Excalidraw 自带导出，因此手绘纹理、嵌入图片、字体子集与文本换行都与 Web 画布一致；`.excalidraw` 不需要浏览器。

-----

<a id="security"></a>
## 安全

场景、导入、图片与导出路径都解析在调用工作区内：`path` 参数含 `..`、以 `/` 开头或含反斜杠即拒绝；软链接祖先解析到最深已存在祖先后仍越出工作区也拒绝。工具使用 node 的 `fs/promises`，不涉及 shell，因此模型提供的路径永远不会逃出工作区或到达 shell。嵌入图片在写入场景前先校验体积，检测到的格式必须与扩展名一致。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

`src/scene.ts` 负责目标解析、按场景文件的进程内锁、原子写入、场景读写、画布描述、导入导出与截图编排，以及渲染器接缝。`src/elements.ts` 负责原始元素增删改查、布局变换与图片写入；`src/drawings.ts` 负责图形管理；`src/render.ts` 驱动无头浏览器，并把 Excalidraw 导出包提供给桥接页。`src/plugin/` 按分组注册工具，并从调用会话解析目标。

场景写入是原子的（先写临时文件再重命名），同一场景文件的读改写在本进程内串行，因此并发工具调用不会交错。渲染器在第一次 SVG/PNG 请求时懒启动，插件卸载时释放。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Web GUI 打磨](../../client/ui-polish/README.zh.md)——画布标签页、图形选择器与场景路由。
- [Workspace 能力](../../workspace/workspace/README.zh.md)——Workspace 所有权与查找。
- [生成的工具目录](../../../docs/tool-catalog.zh.md#reachforstardsh-tool-excalidraw)——精确工具 schema。

-----

<a id="model-experience"></a>
## 模型体验

### Tool schemas

#### What the model sees

模型看到生成的 [`excalidraw_*` schemas](../../../docs/tool-catalog.zh.md#reachforstardsh-tool-excalidraw)：`excalidraw_read` 返回摘要（按类型统计的可见元素数、文本元素、主题）、紧凑元素列表与结构化的画布 `description`，完整场景 JSON 在 128 KB 内一并返回；`excalidraw_write` 用完整场景 JSON 字符串覆盖一个图形；`excalidraw_draw` 用高层描述（`type`、位置、尺寸、可选的 text/points/样式）添加或替换形状，并填充 Excalidraw 渲染所需的全部字段，带标签的容器会生成绑定文本元素；`excalidraw_element_*` 读取与浅合并原始元素；`excalidraw_layout` 变换选区（`align-left` … `duplicate`），复制时重新映射分组、标签与箭头绑定；`excalidraw_import` 用工作区内的 `.excalidraw` 文件替换一个图形；`excalidraw_export` 写出 SVG、PNG 或 `.excalidraw`；`excalidraw_add_image` 把图片文件嵌入为原生图片元素；`excalidraw_screenshot` 渲染 PNG。

#### Token effect

每次调用：有界摘要与拒绝串；完整场景 JSON 仅在 128 KB 上限内出现，写入回显计数而非内容。不注册任何提示段。

#### KV Cache effect

无。工具不注册系统提示指引；schema 在每个部署内是静态的。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **浏览器要求**——`excalidraw_export` 的 `svg`/`png` 与 `excalidraw_screenshot` 需要本机 Chrome/Chromium；缺失时以 `EXCALIDRAW_RENDER_UNAVAILABLE` 失败，不降级输出。
- **扁平预览**——`previewSvg` 缩略图是 node 侧平直渲染；手绘纹理、图片与文本换行只在真实导出中出现。
- **工作区要求**——无归属工作区 agent 会话的调用被拒绝。
- **单进程加锁**——跨进程并发写入仍是最后写入者胜出。
- **画布图片往返**——嵌入图片只有画布保存场景时带上 `files` 才会回到 Web 画布。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>供维护者参考的工作上下文——点击展开</summary>

渲染器模块不在单元覆盖率门禁内，因为它驱动真实浏览器；安装了 Chrome/Chromium 时由 `tests/excalidraw-render.chrome.spec.ts` 覆盖。

</details>
