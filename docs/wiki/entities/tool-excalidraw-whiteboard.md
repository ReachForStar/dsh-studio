---
title: Excalidraw 白板工具（tool-excalidraw 的 17 个模型工具）
type: entity
tags: [excalidraw, 工具, 画布, 渲染, 图形]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# Excalidraw 白板工具（tool-excalidraw 的 17 个模型工具）

## 职责

`@reachforstar/dsh-tool-excalidraw` 把工作区白板能力暴露给调用方 agent：场景读写与导入导出、多图形管理、元素级增删改查、布局变换、外部图片插入、画布描述与 PNG 截图。所有工具从调用会话解析目标工作区；没有所属工作区的调用以 `EXCALIDRAW_NO_WORKSPACE` 拒绝。

同一批文件由 `@reachforstar/dsh-client-ui-polish` 的 `/scene` 路由与画布面板读写，因此模型改动会实时出现在画布标签页上。

## 关键文件

| 文件 | 职责 |
| --- | --- |
| `src/scene.ts` | 场景核心：目标解析、图形 id 校验、进程内锁、原子写、读/写/绘制/导入/导出/截图编排、画布描述、`sanitizeScene`、预览 SVG、渲染器接缝 |
| `src/elements.ts` | 元素级操作：创建/读取/更新/删除、布局（对齐/分布/分组/锁定/复制）、外部图片插入 |
| `src/drawings.ts` | 图形管理：创建/读取/更新/删除/列表 |
| `src/render.ts` | 导出渲染器：探测本机 Chrome、无头启动、桥接页、SVG/PNG 渲染与关闭 |
| `src/errors.ts` | 失败码与 `ExcalidrawToolError`（`EXCALIDRAW_INVALID_ARGUMENT` / `EXCALIDRAW_NO_WORKSPACE` / `EXCALIDRAW_RENDER_UNAVAILABLE`） |
| `src/plugin/` | 按场景、图形、元素、布局、媒体拆分的工具注册；`shared.ts` 解析目标与卡片 |
| `src/index.ts` | 插件入口：`name`、`inject`、`Config`（`chromePath`）、`apply` 汇总注册与卸载时释放浏览器，外加错误类 `ExcalidrawToolError` |
| `src/internal.ts` | 包内实现出口（`/internal` 子路径）：三个实现模块的值导出与随行类型，供 `ui-polish` 的画布路由与同包测试使用，不挂在插件根入口 |

## 接口

### 工具面

| 分组 | 工具 |
| --- | --- |
| 场景 | `excalidraw_read`、`excalidraw_write`、`excalidraw_draw`、`excalidraw_import`、`excalidraw_export` |
| 图形 | `excalidraw_create_drawing`、`excalidraw_get_drawing`、`excalidraw_update_drawing`、`excalidraw_delete_drawing`、`excalidraw_list_drawings` |
| 元素 | `excalidraw_element_create`、`excalidraw_element_get`、`excalidraw_element_update`、`excalidraw_element_delete` |
| 布局 | `excalidraw_layout`（13 个动作） |
| 媒体 | `excalidraw_add_image`、`excalidraw_screenshot` |

- 每个图形类工具接受可选 `drawing`；省略即默认图形。
- 写类结果带 `previewSvg`（超过 64 KB 时不带），供画布卡片显示缩略图。
- `excalidraw_export` 支持 `svg`（默认）、`png` 与 `excalidraw`；前两者经本机 Chrome 渲染，后者只序列化 JSON。
- `excalidraw_read` 返回摘要、紧凑元素列表、结构化 `description`，128 KB 内附完整 `sceneJson`。

### 存储与边界

- 默认图形 `<workspace>/.dsh/excalidraw/scene.json`；命名图形 `drawings/<id>.json`；导出 `exports/<id>.<ext>`；截图 `screenshots/<id>.png`。
- 图形 id 为 1–64 位字母、数字、`-`、`_`，拒绝 Windows 设备名与路径分隔符。
- 场景对象为 `{elements, appState, files?}`；`files` 按文件 id 存嵌入图片。
- 外部图片上限 10 MiB，MIME 由文件头检测并与扩展名交叉校验；截图 PNG 上限 16 MiB。
- 读改写按场景文件在进程内串行；写入先写临时文件再重命名。
- 路径参数拒绝 `..`、前导 `/`、反斜杠，并在解析最深已存在祖先后复查软链接包含关系。

## 上下游依赖

- `@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-workspace`、`@deepseek-ai/cordis`（插件入口）。
- `image-size`（读图片原始尺寸）、`playwright-core`（驱动本机 Chrome，不下载浏览器）、`@reachforstar/excalidraw-export`（`npm:@excalidraw/utils@0.1.5` 的别名，Excalidraw 官方导出实现）。
- 下游：`@reachforstar/dsh-client-ui-polish` 的 `/scene` 路由与画布面板、`docs/tool-catalog.md` 的生成流程。

## 验证与门禁

- 单元测试 163 项（`tests/*.spec.ts`），逐文件 100% 覆盖率；`src/render.ts` 由 `tests/excalidraw-render.chrome.spec.ts` 覆盖，该文件需要本机 Chrome/Chromium——缺失时测试以可读错误说明失败，不静默跳过。
- 工具目录、配置目录、客户端槽位目录由生成器重算；`packages/core/tools/tests/gen-tool-catalog.spec.ts` 硬编码了出厂工具名单，新增工具必须同步。

相关：[Web 面板族](fork-web-panels.md)、[移植决策](../decisions/2026-12-02-excalidraw-tools-port.md)、[渲染器与依赖别名](../queries/excalidraw-renderer-chrome-and-utils-alias.md)、[入口值导出清偿](../queries/plugin-entry-exports-internal-subpath.md)。
