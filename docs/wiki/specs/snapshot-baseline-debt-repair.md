---
title: 会话快照基线债务清偿（test:snapshot 18 红 → 0 红）
type: spec
tags: [snapshots, test-snapshot, fixtures, apply-patch, office, 连接器, 待办]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 会话快照基线债务清偿

## 问题陈述

`pnpm run test:snapshot` 全量回放有 18 个场景失败。失败分两类：

1. **夹具相对当前出厂组合陈旧**（14 个）：出厂组合与插件自 2026-11 起多次变化（`fix(tools): 出厂不提供 apply_patch`、Office 工具改名 `document_*`、连接器插件新增可执行位校验、A2A/SFTP 工具入列），而夹具的最高代际仍是旧文本。回放以最高代际 `session.vN.jsonl` 为脚本来源，于是模型脚本调用已移除的工具、系统提示仍带已删章节、连接器假 CLI 不可执行。
2. **压缩阈值相对当前组合失效**（4 个）：`image-compaction`、`compaction-output-reserve`、`compaction-summary-headroom` 报 `llm-replay: script exhausted`，`model-switch-compaction` 报压缩后仍超阈值。四个场景的合成 `contextWindow` 是在旧工具集下设定的；工具集与系统提示变大后，压缩后的上下文仍高于阈值，触发第二次摘要调用（脚本只有 1 条摘要），或在两次尝试后抛出。

## 验收标准

- 全量 `pnpm run test:snapshot` 0 失败（321 通过 / 2 跳过）。
- 边界例子（成功）：`apply-patch-update` 在出厂组合禁用 `apply_patch` 时，因组合显式 `applyPatch: true` 而通过；`dingtalk-skills` 的 `dws` 夹具带可执行位时通过。
- 边界例子（失败）：`office-progressive-native` 的模型脚本仍写 `office_render` 时失败（`unknown tool`）；`subagent-no-message-tool` 借用 `text-turn` 的提示词侧车时失败（多出 `apply_patch` 章节）。
- `scripts/session-snapshot-corpus.corpus.ts` 的保留角色数从 39 调整为 30，且测试通过。

## 设计决策

- 夹具陈旧用 `DSH_SNAPSHOT=refresh` 重放生成当前代（v6）与侧车，不手工重写会话正文；不删除既有代际。
- 组合自身的语义差异用组合配置表达，不改出厂默认：`apply-patch` 组合显式开启 `applyPatch`。
- 侧车共享只在完整序列一致时成立；不一致时场景自持侧车（删 `systemPromptSource`/`toolSchemasSource`），不修改被借用的 pin。
- 模型脚本调用已移除工具时，按工具改名映射做最小替换（`office_*` → `document_*`、`working_directory` → `job_list`），保留场景语义。
- 连接器假 CLI 的可执行位用 `git update-index --chmod=+x` 记录；仓库 `core.filemode=false`，仅改工作区权限不会被提交。
- 四个压缩场景不改会话正文，只调场景自有的合成 `contextWindow`：阈值取在「压缩后上下文」与「压缩前上下文」之间，并保证无图片的纯文本历史仍低于阈值（保住场景前提）。
- `image-compaction` 是保留代际（`sessionFormat.version: 4`），会话正文不可重写；其系统提示侧车与 `stdout.expected.jsonl` 作为输出侧车手工同步。

## 验证方式

- `corepack pnpm exec vitest run --config vitest.snapshot.config.ts -t <scenario>` 单场景复跑。
- `DSH_SNAPSHOT=refresh ...` 生成夹具后，以回放模式复跑确认。
- 全量 `corepack pnpm run test:snapshot`（`DSH_SNAPSHOT_MAX_WORKERS=24`）。
- `pnpm run typecheck`、`pnpm run lint`、`pnpm run test:docs`。

## 关联

- 清单：`task_todo/task-snapshot-baseline-repair.md`
- 既有登记：[合并上游（2026-11-12）](../queries/upstream-merge-2026-11-12.md)、[fork 自研包的门禁红项清单](../queries/fork-gate-debt.md)
- 相关页面：[第 6 代会话格式发布与 hygiene 全清偿](../queries/session-format-v6-and-hygiene-clearance.md)
