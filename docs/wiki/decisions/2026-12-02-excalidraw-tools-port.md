---
title: 画布工具迁移：并入 excalidraw-tools-mcp 的能力（2026-12-02）
type: decision
tags: [excalidraw, 迁移, 决策, 渲染, 工具面]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 画布工具迁移：并入 excalidraw-tools-mcp 的能力（2026-12-02）

## 背景（现状与约束）

外部项目 [`ReachForStar/excalidraw-tools-mcp`](https://github.com/ReachForStar/excalidraw-tools-mcp)（v0.1.1）是本仓库画布工具的独立演进版：它把工具扩到 18 个，新增多图形、元素级增删改查、布局、图片与截图，并把导出改成 Chrome 内的 Excalidraw 官方实现；本仓库仍只有 `read/write/draw/export` 四个工具与纯 node 平直 SVG 渲染。

约束来自本仓库规则：只有 `dsh` profile 能启动 Node 应用（禁止包级 `bin`）；`packages/*/*/src` 逐文件 100% 覆盖率；模型可见输入必须落日志；客户端文案归 locale；`packages/fs/tool-excalidraw` 是 fork 自研包，不经上游合并。

## 备选方案（各方案优劣）

| 方案 | 优点 | 缺点 |
| --- | --- | --- |
| 原样移植整包（含 MCP 服务与 CLI） | 与外部项目完全一致 | 违反 application-launch 规则；本仓库只有 MCP 客户端半边 |
| 只移植纯 node 部分，保留平直 SVG | 依赖最少 | 没有 PNG、没有手绘纹理与文本换行，截图不可用 |
| 移植插件工具面 + Chrome 官方导出，配套改造 Web 画布 | 功能齐、与画布导出一致、可由画布查看 | 新增两个依赖、需要本机 Chrome |
| 以外部包作为 npm 依赖再包一层 | 代码零拷贝 | 包未发布到 npm；场景目录是 `.agents`；无法适配本仓库约定 |

## 决策（选定方案）

1. **只移植 cordis 插件工具面**：17 个工具，全部 `excalidraw_` 前缀；`excalidraw_export_to_json` 与 `excalidraw_export format:"excalidraw"` 重复，合并后只留后者。不移植 MCP 服务、stdio/HTTP 传输与 `excalidraw-mcp` 命令。
2. **场景目录保持本仓库约定**：`.dsh/excalidraw/`（外部用 `.agents/excalidraw`，与仓库的 agent 笔记目录冲突）。
3. **导出走 Chrome 官方渲染**：`playwright-core` 驱动本机 Chrome，`@excalidraw/utils@0.1.5` 的官方导出函数经回环 HTTP 提供给桥接页；找不到浏览器时报 `EXCALIDRAW_RENDER_UNAVAILABLE`，不降级输出。纯 node 的 `sceneToSvg` 只保留给 `previewSvg` 缩略图。
4. **多图形带客户端支持**：`/scene/current`、`/scene/write` 接受 `drawing`，新增 `/scene/list`；画布面板提供图形选择器，并把场景 `files`（嵌入图片）随加载与保存往返。
5. **数值边界沿用外部决策**：`read` 回显 128 KB、单次绘制 256 元素、描述 300 元素/64 KB、图片 10 MiB、截图 16 MiB、预览 64 KB。
6. **错误类型化**：新增 `ExcalidrawToolError` 与三个失败码；工具边界（JSON schema）负责参数类型，核心函数只做语义校验。
7. **渲染器纳入覆盖率**：`src/render.ts` 由真实浏览器测试覆盖到 100%（浏览器探测、桥接服务、超时、懒启动与关闭各分支）；测试需要本机 Chrome/Chromium，缺失时以可读错误失败。

## 理由（决策依据）

- 工具面与外部项目一致，但保留本仓库的会话-工作区解析，不引入第二套 `workspace` 参数面。
- 官方渲染保证手绘纹理、嵌入图片、字体子集与换行同画布一致；node 侧自绘无法复现这些，只能当缩略图。
- 客户端必须同步，否则命名图形与图片只在磁盘上存在：画布看不到，用户第一次编辑还会把 `files` 抹掉。
- 17 个工具让模型可见 schema 变大，但按动作拆分后每个参数与错误信息只服务一个动作；preset 提示词只点到高频能力。

## 后果（影响与后续）

- 新增 `src/scene.ts`、`elements.ts`、`drawings.ts`、`render.ts`、`errors.ts`、`plugin/`；`src/index.ts` 只做汇总注册。
- 依赖增加 `image-size`、`playwright-core`、`@excalidraw/utils@0.1.5`（以 `@reachforstar/excalidraw-export` 别名安装，原因见[渲染器与依赖别名](../queries/excalidraw-renderer-chrome-and-utils-alias.md)）。
- 画布面板新增图形选择器、`files` 往返与 14 个工具卡片；`/scene` 路由新增 `/scene/list` 与 `drawing` 参数。
- 需要同步的生成物：`docs/tool-catalog.md`/`.zh.md`、`docs/config-catalog.*`、客户端槽位目录、preset 提示词与 `snapshots/web/fresh-round-trip/system-prompt.expected.md`、`scripts/package-dependency-policy.ts`、`scripts/plugin-entry-existing-exports.ts`。
- 相关：[白板工具实体](../entities/tool-excalidraw-whiteboard.md)、[渲染器与依赖别名](../queries/excalidraw-renderer-chrome-and-utils-alias.md)、[Web 面板族](../entities/fork-web-panels.md)。
