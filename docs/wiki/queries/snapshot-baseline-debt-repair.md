---
title: 会话快照基线债务清偿（test:snapshot 18 红 → 4 红）
type: query
tags: [snapshots, test-snapshot, fixtures, apply-patch, office, 连接器, 侧车]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 会话快照基线债务清偿

## 问题

`pnpm run test:snapshot` 全量回放 18 个场景失败。逐项归因后分两类：14 个是夹具相对当前出厂组合陈旧，4 个是脚本轮次不足（需密钥补录）。

## 根因

回放以**最高代际**的 `session.vN.jsonl` 为脚本来源，而夹具的最高代际停留在旧文本。2026-11 以来的四处变化让旧脚本失效：

| 变化 | 影响 |
| --- | --- |
| `fix(tools): 出厂不提供 apply_patch`（2026-12-01 的提交，base 组合 `applyPatch: false`） | 借用了 `text-turn` 提示词侧车的场景缺少 `apply_patch` 章节；`apply-patch-*` 场景的模型脚本调用已禁用工具 |
| Office 工具改名 `document_*`（`0.2.3-alpha.2`） | `office-progressive-native` 的最高代际 v5 仍调用 `office_render`，报 `unknown tool` |
| 连接器插件新增 `X_OK` 可执行位校验 | 四个连接器场景的假 CLI 夹具在 git 里是 `100644`，插件加载即失败 |
| A2A/SFTP 工具入列、提示词新增 SSH/SFTP 章节 | `persistent-pwsh-padded-completion` 与 `fs-glob-sampling` 借用的侧车过期 |

`office-progressive-native` 是「最高代际即脚本来源」的第三个实例：v4 已在「为 document 工具名刷新录制」那次提交中改为 `document_render`，但合并上游带来的 v5 又写回 `office_render`。

## 解法

- **连接器**：`git update-index --chmod=+x` 记录四个假 CLI 的可执行位。仓库 `core.filemode=false`，只 `chmod` 工作区不会被提交。
- **apply-patch 组合**：在 `apply-patch-update` 的 `cordis.yml` 与 `cordis.snapshot.yml` 给 `tool-fs` 显式 `config: { applyPatch: true }`。场景语义就是测试该工具，不改出厂默认。
- **侧车共享**：共享只在完整序列一致时成立。`subagent-no-message-tool`、`subagent-tool-filter`、`persistent-pwsh-padded-completion`、`fs-glob-sampling` 删除过期的 `systemPromptSource`/`toolSchemasSource`，改自持侧车；被借用的 pin（`text-turn`、`apply-patch-update`）不动。
- **模型脚本改名**：`office-progressive-native` v5 的 `office_render` → `document_render`（assistant 消息与 `tool/call` 两处），`ptc-cancel` v5 的 `working_directory` → `job_list`（v4 本来就是 `job_list`，`cancel.mjs` 也只认 `job_list`）。
- **重放生成**：以上均用 `DSH_SNAPSHOT=refresh` 生成当前代（v6）与侧车，不手工重写会话正文，不删既有代际。
- **语料库门禁**：6 个场景从保留代际转为当前代，`scripts/session-snapshot-corpus.corpus.ts` 的 `retainedRoles` 39 → 33。

## 涉及模块

- `snapshots/session/{apply-patch-update,subagent-no-message-tool,subagent-tool-filter,persistent-pwsh-padded-completion,fs-glob-sampling,office-progressive-native,dingtalk-skills,feishu-skills,wecom-skills,tencent-meeting-skills}/`
- `snapshots/sdk/ptc-cancel/`
- `scripts/session-snapshot-corpus.corpus.ts`
- 规格：`docs/wiki/specs/snapshot-baseline-debt-repair.md`

## 复发预防

- 出厂组合改工具默认值（启用/禁用、改名）后，必须跑一次全量 `test:snapshot`，把「借用侧车」的场景一并 refresh；借用的前提是完整序列一致。
- 连接器假 CLI 夹具新增时，用 `git update-index --chmod=+x` 落可执行位；`core.filemode=false` 下 `git add` 不会自动带上。
- 合并上游后，若某场景出现比 fork 更高的代际，先核对那一代的模型脚本是否调用当前存在的工具，再决定是否 refresh。

## 剩余阻塞

`image-compaction`、`compaction-output-reserve`、`compaction-summary-headroom`（`llm-replay: script exhausted`）与 `model-switch-compaction`（压缩后仍超阈值）需 `DEEPSEEK_API_KEY` 环境执行 `pnpm run test:snapshot:record`；本机 `.env` 无密钥。
