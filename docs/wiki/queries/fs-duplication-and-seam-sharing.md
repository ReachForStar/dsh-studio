---
title: 文件系统族克隆块清零与接缝共享（2026-12-02）
type: query
tags: [重复度, jscpd, ctx.fs, 接缝, 沙箱围栏, 字面编辑, 重构]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 文件系统族克隆块清零与接缝共享（2026-12-02）

## 问题

`pnpm run duplication` 基线 87 块，其中 7 块落在文件系统族：3 块是 `packages/fs/fs-local/src/fsio.ts` 与上游接缝包 `packages/fs/fs/src/text.ts` 的重复（`decodeUtf8`、`decodeUtf8Stream`、`applyLiteralEdit` 的头段），1 块是 `fsio.ts` 内 `indentationMatch`/`anchorMatch` 的行窗口 span 计算，1 块是 `packages/fs/fs-sandbox/src/index.ts` 与 `packages/remote/fs-sftp/src/index.ts` 的 `checkedTarget`，2 块在 `fs-sftp` 内部（读流消费、写前检查）。

## 根因

`dsh-fs` 已经承载了「接缝的共享文本机制」（`text.ts`，`fs-sftp` 早就整块 import 它），但 `fs-local` 一直留着自己的一份拷贝，逐年漂移；沙箱围栏与 SFTP 后端的 `checkedTarget` 各自重写同一段「模式闸门 + 可写根包含性 + `FS_SANDBOX_DENIED` 文案」；`fs-sftp` 的 `readBytes`/`readByteRange` 与 `writeText`/`writeBytes` 成对重写同一段前/后处理。

## 做法

- 块 1、2（`decodeUtf8`、`decodeUtf8Stream`）：删掉 fs-local 的私有实现，改为从 `@deepseek-ai/dsh-fs` 导入；流式解码器改用 `createUtf8StreamDecoder()`，顺带消掉 fs-local 从 `node:util` 取 `TextDecoder` 与接缝全局类型不一致的问题（`text.ts` 的工厂正是为此存在）。
- 块 3（`applyLiteralEdit` 头段）：把两处逐字相同的**前置**——搜索串与替换串的 LF 归一、空搜索即 `FS_EDIT_NOT_FOUND`——抽成接缝导出的 `normalizeLiteralEdit`。匹配与拼接没有合并，见下节。
- 块 4（fsio 行窗口 span）：抽 `windowSpan(contentLines, start, lineCount)`，`indentationMatch` 与 `anchorMatch` 共用。
- 块 5（两个后端的 `checkedTarget`）：抽到新模块 `packages/fs/fs/src/sandbox-fence.ts` 的 `fenceWritableTarget(policy, target, canonicalize, isContained)`。模式闸门、`writableRoots` 循环、两条 `FS_SANDBOX_DENIED` 文案归接缝；fs-sandbox 传入 `isPathUnder`（异步、走文件系统身份兜底），fs-sftp 传入 `isRemotePathUnder`（纯词法）。`danger-full-access` 仍原样返回调用方 target，`read-only` 仍拒绝，`workspace-write` 仍先 `resolve` 出 fresh target 再做包含性判断并返回该 fresh target。
- 块 6（`readBytes`/`readByteRange`）：抽私有方法 `readStreamBytes(file, displayPath, signal, limit?)`，字节上限只在 `readBytes` 传入，失败映射与关闭句柄在方法内。
- 块 7（`writeText`/`writeBytes`）：抽私有方法 `preflightWrite(...)`，返回 `{ checked, path, existing }`，围栏、stat、`FS_NOT_REGULAR_FILE`、`FS_STALE_VERSION`、`FS_NOT_OBSERVED` 的判定顺序不变。

## 取舍与遗留

**为什么不合并 `applyLiteralEdit` 的匹配器**：fs-local 与接缝两份实现是可观察地不同的词表——fs-local 还会把 `–—` 归一成 `-`、行号 gutter 正则只认 `[|:]`、转义只翻单反斜杠的 `n/t/r`、块锚点是「全行 0.8 相似度」且要求 ≥2 行，而接缝要求首尾非空行命中加 0.8；容错阶段对 `replaceAll` 的处理也不同（接缝在容错阶段可批量替换，fs-local 只替换首个并报歧义）；歧义消息一边带 `near lines …`、一边不带。合并等于改行为与模型可见错误文案，因此只共享前置，匹配器留作债务：若要统一，需先定夺谁的容错词表是契约，并同步两侧用例与快照。

**为什么共享 helper 只能从包根导出**：`dsh-fs` 与 `dsh-fs-local` 的 `tsconfig` 都是 `rootDir: src` 的 composite 工程，且 `tsconfig.base.json` 的 `paths` 只映射包根；跨包子路径 `@deepseek-ai/dsh-fs/src/text.ts` 会把对方源码拉出 rootDir（TS6059），仓库里也没有这种用法先例。因此本次给 `dsh-fs` 入口**纯新增**三个导出（`normalizeLiteralEdit`、类型 `LiteralEditStrings`、`fenceWritableTarget`），既有导出集合、`package.json` 的 `exports`、`ctx.fs` 服务定义一字未改。

**为什么围栏放在 `dsh-fs`**：它能同时值导入 `@deepseek-ai/dsh-sandbox#writableRoots`（该包已是 `dsh-fs` 的 peer，且 `dsh-fs` 已有值导入 peer 的先例 `dsh-llm#HarnessError`），而 `dsh-sandbox` 反过来要造 `FS_SANDBOX_DENIED` 就得依赖 fs 的错误分类；`fs-sandbox` 又不能被 `fs-sftp` 依赖（会把 `dsh-fs-local` 拖进远端后端）。这与 `text.ts`「接缝承载各后端共用机制」的既有定位一致。

**未决**：`fs-sandbox` 的 `checkedRemoval` 仍内联同一套闸门（它删父目录而非 target，错误文案的路径口径也不同），本次未纳入以避免扩大面；`fs-local` 自留的 `normalizeLineEndings`/`detectLineEndings`/`restoreLineEndings` 与 `text.ts` 逐字相同但未被 jscpd 报出（每段不足阈值），同样留待统一 `applyLiteralEdit` 时一并收敛。

## 验证

- `pnpm run duplication`：87 → 80 块，本路 5 个文件不再出现在报告里，且没有新增克隆。
- `pnpm exec vitest run packages/fs/fs/tests packages/fs/fs-local/tests packages/fs/fs-sandbox/tests packages/remote/fs-sftp/tests`：12 个文件、360 过 / 4 跳过。
- `pnpm run build:artifacts`、`pnpm run typecheck`、`pnpm run lint` 全过。
