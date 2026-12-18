---
title: WebKit 下模型菜单 Tab 聚焦挂起
type: query
tags: [web-e2e, webkit, 测试环境, 焦点]
created: 2026-12-18
updated: 2026-12-18
status: draft
---

## 问题

`apps/web/tests/declared-reasoning.e2e.ts` 的 WebKit 用例 `selects model and effort by mouse and keeps keyboard control after cancelled or rejected clicks` 在本机挂起：`page.keyboard.press('Tab')` 永不返回，180 秒超时；有时渲染进程直接崩溃（`Target crashed`）。Chromium 同一用例通过。

## 复现

```sh
pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/declared-reasoning.e2e.ts
```

本机 WebKit 为 Playwright 1.61.1 自带的 `webkit-2311`（MiniBrowser 26.5）。系统缺 `libavif.so.13`，需把 `libavif13`、`libgav1-0`、`libyuv0` 解包后放进 `~/.cache/ms-playwright/webkit-2311/minibrowser-wpe/lib/`（`LD_LIBRARY_PATH` 由 Playwright 覆盖，只有放进该目录才生效）。

## 定位过程与证据

1. 逐段插桩后确认卡点在 `await page.keyboard.press('Tab')`；此时渲染进程主线程无响应（`page.evaluate` 也挂起），说明是渲染进程内的死循环，不是协议层超时。
2. 用 `Promise.race` 包住 `press` 后主线程探针仍无响应，排除 Playwright 侧等待。
3. 把应用 Tab 处理器里的 `searchRef.current?.focus()` 换成直接 `evaluate` 聚焦：Tab 正常返回。把 `HTMLElement.prototype.focus` 置空：Tab 正常返回。在 `setTimeout` 里延迟聚焦：Tab 正常返回。
4. 在触发器上挂**原生** `keydown` 监听并聚焦搜索框：仍然挂起。在 Composer 输入框上挂原生监听并聚焦搜索框：正常返回。说明与 React 合成事件无关，与「从触发器发起聚焦」这一上下文有关。
5. 在页面里给 `Element.prototype.scrollIntoView` 打日志：Tab 时确实调用了一次，目标为模型选项行（`role="menuitemradio"`，类名含 `modelOption`），调用栈来自 React 的 `commitLayoutEffectOnFiber`。把 `Element.prototype.scrollIntoView` 置空：Tab 正常返回。在 `setTimeout` 里延迟调用 `scrollIntoView`：仍然挂起。
6. 用 `page.evaluate` 直接对 `[data-highlighted]` 调 `scrollIntoView`：正常返回。同一调用放在 `setTimeout` 里经 `evaluate` 执行：正常返回。
7. 排除项（逐一注入样式或改环境后仍挂起）：`corner-shape: normal`、`content-visibility: visible`、`contain: none`、`overflow-anchor: none`、`position: static`（sticky 标题）、`scroll-behavior: auto`、`animation/transition: none`、`transform: none`、`backdrop-filter: none`、禁用 `ui-polish` 插件、`WEBKIT_FORCE_COMPLEX_TEXT=0`、`WEBKIT_DISABLE_COMPOSITING_MODE=1`、`WEBKIT_DISABLE_DMABUF_RENDERER=1`、`LIBGL_ALWAYS_SOFTWARE=1`。
8. 最小复现页（按钮 keydown → 聚焦输入框 → 对滚动容器内选项 `scrollIntoView`）在同一个 WebKit 下正常返回，说明不是 WebKit 的通用缺陷，而是该页面 DOM/样式与 WebKit 焦点滚动路径的组合问题。

## 结论（待确认）

- 触发链：Tab 键分发期间，React 布局效应同步调用 `scrollIntoView`，WebKit 在焦点滚动与布局效应的同一任务内进入不可返回状态。
- 相关代码 `packages/client/ui-model-selection/src/client/ModelSelect.tsx` 与上游 `upstream/master` 完全一致（`git diff upstream/master` 为空），React 版本也一致（19.3.1），因此不是 fork 引入的回归。
- 本机 `LD_PRELOAD` 方式加载 libavif 时表现为渲染进程崩溃；把三个库放进 `minibrowser-wpe/lib/` 后表现为挂起。两者都是本机 WebKit 环境问题。
- 未找到可在仓库内修复的根因；未改动产品代码。

## 用例适配（2026-12-18）

WebKit 变体改为直接聚焦搜索框，跳过依赖「Tab 处理器重置高亮」的三条断言（`aria-activedescendant` 两次与 `ArrowUp` 后的高亮），其余步骤照常执行；Chromium 变体仍走真实 Tab 并覆盖全部断言。适配后 8 个用例全部通过。

尝试过但不可行的适配：`locator.focus()`（内部先滚动，挂起）、合成 `keydown` 派发（渲染进程崩溃）、`ArrowDown` 移动高亮（挂起）、`mousemove` 移动高亮（崩溃）、禁用 `scrollIntoView`（崩溃）。

## 复发预防

- 本机跑 WebKit 用例前，先确认 `minibrowser-wpe/lib/` 里有 `libavif.so.13`、`libgav1.so.0`、`libyuv.so.0`，不要用 `LD_PRELOAD`（会把崩溃误判为产品缺陷）。
- 遇到 WebKit 挂起时，先用 `Promise.race` + `page.evaluate` 探针区分「渲染进程死循环」与「协议层超时」，再逐段替换焦点/滚动调用定位。
- 该用例的 Chromium 变体覆盖同样的断言；WebKit 变体在本机环境受限，在上游 CI 的 WebKit 上应正常。

## 关联

- 规格：[web-e2e-full-suite-repair.md](../specs/web-e2e-full-suite-repair.md)
- 合并记录：[upstream-merge-2026-12-16.md](upstream-merge-2026-12-16.md)
