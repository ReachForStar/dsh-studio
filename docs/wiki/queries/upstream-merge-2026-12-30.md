---
title: 合并上游 upstream/master（2026-12-30，0.4.1-alpha.1）
type: query
tags: [合并, 上游同步, 冲突解决, 0.4.1-alpha.1]
created: 2026-12-30
updated: 2026-12-30
sources: []
status: active
---

## 概况

上游自 0.4.0-rc.1（merge-base `a27af8b272`）推进 356 个提交到 `0.4.1-alpha.1`（vendor cordis 4.3.1-alpha.1，含 `dsh-v0.4.0-rc.2` 发布）。112 处冲突（94 UU / 16 DU / 2 UD）全部解决，合并提交 `51cecc4911`，适配批次 `3b1a94c922`。规格见 `specs/upstream-merge-2026-12-30.md`。

## 主要冲突取舍

- **保持删除**：16 个 `.github/workflows/*.yml`、`scripts/ci-workflow.spec.ts`、`scripts/tests/ci-master-*.spec.ts`、`session-persistence-sqlite/tests/fixtures/loader/driver.ts`（fork 有意删除，上游修改后仍保持删除）。
- **preset 体系**：上游引入 `availability`（legacy/hidden）字段并把预设重构为 Chat/Code 默认；fork 需要 `backend`（pi）字段与 `cordis/xingchen-qiming/pi` 三预设。registry 定义融合两字段，词典键保留，`cordis.patch.yml`/`pi.patch.yml`/`xingchen-qiming.patch.yml` 保留且 `defaultId` 断言按 fork 语义取 `standard`。
- **写 API 重构**：上游把 `writeText/writeBytes` 的第三参 `expected` 并入 `FsWriteOptions`（含必填 `createMode`）。fork 的 `workspaceFiles.write/writeBytes`、fs-sftp、SSH helper、全部测试调用点适配；`createMode` 取 `0o644`。
- **workspace-files**：上游重构为只读宿主路由并新增 `readFileBytes`（hostId 分块读，Office 预览用）；fork 的 `write/writeBytes/delete` Remote 方法保留，写分派经 `writeOpsOf`（local → `ctx.fs`，远端 → `remote.files`）。
- **RPC Blob 载体**：上游二进制响应改 Blob（`RemoteDecoded`）。fork 自研预览体 Docx/Pptx 经新增 `useBlobBytes`（`packages/client/ui-sidebar-documentpreview/src/client/blob-bytes.ts`）异步解码（鸭子判断先行，跨 realm Uint8Array 兼容）；Image/Video 链路类型改 Blob；`VideoBody` 保留 `new Blob([data], { type })` 保证测试断言的 mediaType。
- **圆角规范**：上游门禁新增 `unscaledLiteralRadii`（>3px 字面值必须 scale 或 token）与 superellipse capsule 检查。fork 样式适配：4px 改 `calc(Npx * var(--dsw-corner-radius-scale, 1))`；`StatsFloat`/`Slider` 的圆端条写 `999px` + `corner-shape: round`；`ExcalidrawToolView` 改用 token（`--dsw-radius-md/sm`）；例外清单清空。
- **vitest.config.ts 重建**：合并中被误清空后按上游为基底重建，保留 fork 的 excalidraw CSS alias、`tests/**/*.spec.ts` include、`localTestTimeout`、fork 覆盖率债务豁免块；注意展开顺序必须 `localTestTimeout → ciCaseRetry → laneTestBudget`（budget 需最后生效覆盖 30s 本地预算，否则 `lane-test-budget` fixture 的 [3,3] 期望变 [3,2]）。
- **保持 fork 侧**：agent notes 的 CI 描述（fork 已放弃云端 CI）、`package.json` 根的 `dsh` 脚本走构建产物面（`node apps/cli/lib/bin.js`）、cordis.patch.yml 的 webhook 插入与 `default: standard`、doc-development 的占位链接。

## 生成物与哈希

- `verify-translation-pairing --write --all` 重录 12 份哈希；最终 1393 对一致。
- `gen-sdk-preset-patches` 重生成 7 份预设声明（web-app 与 sdk-preset 的 patch 顺序改按上游：ptc/chat/standard/minimal + fork 三预设）。
- staged lint 的 125+ 处 unused oxlint-disable 指令按 lint 输出批量移除（上游演进 + 本机 oxlint 1.81 判定差异）。

## 验证结果

- typecheck run-gates 5 passed；build run-gates 10 passed。
- 全量 test：76424 通过；仅剩 `cua-platform.spec` 2 个失败——worktree 对比 fork 基线 b504a735 同样失败，属既有失败而非本次回归。

## 基线判定方法

用 `git worktree add tmp/baseline-wt <基线提交>` + symlink `node_modules` 复跑失败用例，区分「合并引入 / 既有失败」。本轮 cua-platform 的 darwin/linux 分支在 fork 基线即红（模拟平台下 disable 后 loader entries 不移除），故不在本次修复范围。

## 关联

- 上一轮：[upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 规格页：[upstream-merge-2026-12-30.md](../specs/upstream-merge-2026-12-30.md)
