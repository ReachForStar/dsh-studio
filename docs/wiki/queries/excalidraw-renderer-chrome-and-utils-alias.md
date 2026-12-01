---
title: Excalidraw 渲染器：本机 Chrome 与 @excalidraw/utils 的依赖别名
type: query
tags: [excalidraw, 渲染, chrome, 依赖, 类型解析]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# Excalidraw 渲染器：本机 Chrome 与 @excalidraw/utils 的依赖别名

## 问题

把画布工具迁回来后，`pnpm run build:artifacts` 的客户端编译器报出两处新错误：

- `ExcalidrawPanel.tsx` 的 `exportToBlob({elements, appState, files, mimeType, background})` 与 `exportToSvg({elements, ...})` 被判定参数不匹配，期望的是 `{data, config}`。
- 同一批调用在运行期一直正常，画布的 PNG/SVG 导出可用。

## 根因

- `@excalidraw/excalidraw@0.18.1` 的类型声明把导出函数转发到 `@excalidraw/utils/export`，而它的运行时导出函数是自带实现，签名是旧的 `{elements, appState, files, …}`。
- 安装 `@excalidraw/utils@0.1.5` 之后，该声明第一次可解析，暴露的是新签名 `{data, config}`；客户端代码按旧签名调用，于是类型不匹配而运行期仍然正确。
- 取消依赖也不行：宿主渲染器需要那份官方导出实现，才能在 Chrome 里复现手绘纹理、图片与换行。

## 解法

以 npm 别名安装同一份包：`"@reachforstar/excalidraw-export": "npm:@excalidraw/utils@0.1.5"`。

- pnpm 在虚拟存储里仍按真实包名存放，但工作区里不再出现名为 `@excalidraw/utils` 的解析目标，`@excalidraw/excalidraw` 的转发声明重新变成不可解析，客户端调用回到原先的“无类型”状态，编译器不再按新签名校验；画布运行期行为不变。
- 宿主侧 `src/render.ts` 用 `require.resolve('@reachforstar/excalidraw-export')` 取官方导出包路径，桥接页拿到的是同一份 `0.1.5`，并使用新签名 `{data, config}`。两条路径互不干扰。

## 涉及模块

- `packages/fs/tool-excalidraw/src/render.ts`：`bundlePath()` 解析别名包；`BRIDGE_HTML` 用 `exportToSvg({data, config})`、`exportToBlob({data, config})`。
- `packages/client/ui-polish/src/client/ExcalidrawPanel.tsx`：继续按 `0.18.1` 运行时代码的旧签名调用导出。
- `packages/fs/tool-excalidraw/package.json`：`playwright-core`、`image-size`、别名依赖。

## 渲染器实现要点

- 浏览器懒启动：第一次 SVG/PNG 请求才 `import('./render.ts')`，插件卸载时 `shutdownRenderer()` 只关闭已加载的浏览器，从未导出过则不导入 playwright。
- 桥接页由回环地址上的临时 HTTP 服务提供：`/utils.js` 返回官方导出包，其余路径返回桥接 HTML；请求回调里 `require.resolve` 失败只影响该响应，不崩进程。
- 渲染串行（单页、字体与 canvas 状态全局）；启动/渲染各有超时，失败包成 `EXCALIDRAW_RENDER_UNAVAILABLE` 并丢弃坏浏览器，后续请求可重试。
- 找不到 Chrome 时直接报错并提示安装，或通过插件 `chromePath` 配置指定可执行文件。

## 验证

- `tests/excalidraw-render.chrome.spec.ts`（有 Chrome 时运行）：真实渲染 SVG/PNG、端到端 `export` 与 `screenshot`，并断言 PNG 头 `89504e47`。
- `tests/excalidraw-scene.spec.ts`：注入渲染接缝验证导出编排的路径、默认文件名、透明背景与体积上限。
- `tests/excalidraw-render.chrome.spec.ts` 覆盖 `src/render.ts` 全部分支：候选路径与 `launchArgs`、桥接服务的成功/无法解析/无法读取/二次关闭、超时三种拒绝形态、并发串行、启动失败后恢复、卸载后拒绝渲染；文件在无 Chrome 时以可读错误失败。
- 客户端编译器修复的回归信号是 `pnpm run build:artifacts` 的 client compiler 门通过。

## 复发预防

- 升级 `@excalidraw/utils` 或 `@excalidraw/excalidraw` 时先跑 `build:artifacts`：两者签名不一致会立刻在客户端编译器暴露。
- 不要同时把 `@excalidraw/utils` 以真实包名加入工作区：那会把客户端代码重新纳入新签名校验。
- 桥接页改动后必须用 Chrome 集成测试确认径向填充、图片与换行仍正确；`previewSvg` 的平直渲染不能代表导出结果。
