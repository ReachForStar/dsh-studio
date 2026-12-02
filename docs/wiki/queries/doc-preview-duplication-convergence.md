---
title: 文档预览族的重复度收敛（ui-sidebar-documentpreview / ui-paper-reader）
type: query
tags: [jscpd, duplication, pdf, docx, pptx, client, 论文, 已实现]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 文档预览族的重复度收敛（ui-sidebar-documentpreview / ui-paper-reader）

## 问题

`pnpm run duplication`（jscpd，minTokens 60 / minLines 6 / mode mild，tests 不进统计）在仓库基线 87 块克隆；文档预览两包（`ui-sidebar-documentpreview` 与 fork 自研的 `ui-paper-reader`）名下占 13 块：pdf 资源装配、页渲染、Worker 运行时、文本层各一块（8 块），html 有界请求体读取 1 块，docx/pptx 编辑样板 2 块，`face.ts` 写完成续步 1 块，image/video 预挂载状态 1 块。

## 根因

同一套 PDF.js 装配（内联 Worker 源码 + `BinaryDataFactory` + `loadingTask` + 逐页栅格 + 文本层）和同一套「解析 → 编辑 → 保存」样板，在两个包里各写了一遍；`face.ts` 的 `save`/`saveBytes` 与 image/video 的四个前置分支也是复制粘贴的产物。

## 解法

### 可抽的 5 块：本包内抽共享实现

- `ui-sidebar-documentpreview/src/client/office/OfficeDraftBody.tsx`：docx 与 pptx 共用的编辑样板。格式只提供 `view`（解析结果或原因）、`blocks(drafts)`、`changed(drafts, baseline)`、`draft(texts)` 与 `saveBytes`；编辑态、dirty 判定、保存屏障和错误行共用一份。两块的差异只剩 `paragraph`/`slide` 的标题键与 draft 值类型。
- `ui-sidebar-documentpreview/src/client/media-preview.tsx`：`mediaPreview()` 把 image 与 video 的预挂载状态收成 `notice | ready` 二择：字节或后缀缺失 → unsupported，Blob URL 仍属于上一份字节 → loading（旧 URL 不代表现字节，所以不算失败），分配被拒 → failed。调用点只留元素渲染。
- `face.ts`：`save` 与 `saveBytes` 共用 `writeThrough(tabId, signal, commit)`，写完成后置版本、判代、上报失败的续步只有一处。

### 不可抽的 9 块：登记的债务

- `ui-paper-reader/src/client/pdf/{assets,render,runtime,text}.ts`（8 块）：客户端 bundle 纯性门禁（`packages/client/tsdown.client.ts` 的 `dsh-client-bundle-purity`）在构建期拒绝任何不在默认 external、本包 `dsh.client.external`、内联安全 wire 层或生成式 remote 名单里的跨插件值导入——跨插件值导入要么内联出重复的运行时实例，要么需要模块表答不出的 specifier。这些文件都在 `src/client/` 下，收成一份要新建共享发布包并在两处声明模块请求，超出结构重构边界，故各持一份，理由写在 `/* jscpd:ignore-start */` 上方。
- `ui-paper-reader/src/http.ts` ↔ `ui-polish/src/background-service.ts`（1 块）：两段有界读取只差错误类型与文案（`PaperRequestError(413, …)` 对 `Error('background: image too large')`），而两包互不依赖；收成一份要新增跨包依赖边，同样登记债务。

### 顺带修掉的既有 flaky（不是本轮引入）

`ui-paper-reader/tests/pdf-viewer.client.spec.tsx` 的「每一页都渲染」用例断言 `getAllByRole('img')` 为 2，`start()` 的 `ready()` 却只等到第一个画布：无 `IntersectionObserver` 时第 2 页的 `requested` 由 effect 在下一提交里置真，两次 `setReady` 落在不同提交，断言就会抢在第 2 页之前。回退全部改动后该用例 6 跑 2 败、恢复改动后 5 跑 2 败，频率一致——基线本就 flaky，与本轮 pdf 去重（只加了 ignore 注释）无关。修法是让 `ready()` 等到 `document.numPages` 个画布，断言与生产代码均不动。

## 验证

- `pnpm run duplication`：87 → 74 块，本路两包与 `ui-polish/src/background-service.ts` 的克隆块全部消失，无新增克隆。
- `pnpm exec vitest run packages/client/ui-paper-reader/tests packages/client/ui-sidebar-documentpreview/tests`：82 文件 / 925 用例通过；带 flaky 修复的 spec 另跑 10 次全过。
- `pnpm run build:artifacts`（8 门禁）、`pnpm run typecheck`（5 门禁）、`pnpm run lint`（零红项）通过。
- 提交 `refactor(doc-preview): 收敛文档预览的 pdf 与正文渲染实现`（落在 `refactor/dup-doc-preview`）。

## 遗留

- 债务的 9 块若要真正消除，需要要么把 PDF.js 装配下沉到一个两包都能声明的共享发布包（客户端模块请求 + 发布布局），要么给 `ui-polish` 与 `ui-paper-reader` 建立跨包依赖边；两者都改变发布接口，须单独决策。
