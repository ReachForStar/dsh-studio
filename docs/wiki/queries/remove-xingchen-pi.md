---
title: 下线星辰路由与自研 Pi 后端（2026-12-10）
type: query
tags: [下线, xingchen, pi-agent-loop, subagent-pi, 会话事件词汇, 保留声明]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 下线星辰路由与自研 Pi 后端（2026-12-10）

## 问题

仓库同时承载两套自研模型编排能力：星辰（`@reachforstar/dsh-xingchen`）与自研 Pi 后端（`@deepseek-ai/dsh-pi-agent-loop`、`@reachforstar/dsh-subagent-pi`）。要求下线这两套能力，同时保留上游自带的 Pi LLM 适配器。

## 保留判据

用户给出的判据是「Pi 包按来源区分：上游实现保留，自研实现删除」。按上游 `master` 是否含该包核实：

| 包 | 上游是否存在 | 处理 |
| --- | --- | --- |
| `packages/xingchen/xingchen` | 否 | 删除 |
| `packages/core/pi-agent-loop` | 否 | 删除 |
| `packages/subagent/subagent-pi` | 否 | 删除 |
| `packages/llm/llm-pi-ai` | 是 | 保留 |

`llm-pi-ai` 内含一处 fork 自研扩展（「修复无内置目录网关的运行期模型解析」：为既无内置目录、又未列 `models` 的路由按运行期端点读取 `/models`）。它留在上游包内，不属本次下线对象；删除整个包会在下次合并上游时被带回并产生冲突。

## 根因：包可以删，已写入磁盘的词汇不能删

`xingchen/dispatch-progress` 与消息来源 `a2a-seat` 都是**已发布会话格式的一部分**。写入点 `agent.session.append('xingchen/dispatch-progress', {...})` 未传 `ignorable`，因此该事件在读取端属于 required；`packages/session/session-format-v3-to-v4/src/validation.ts:79` 对「不在当前词汇表且未标 `ignorable`」的事件抛 `SessionFormatUnsupportedMigrationError`。

若只删包，生成器重新生成 `packages/core/session/src/known-event-types.ts` 时会移除该事件名，含该事件的历史会话将永久不可读。

解法沿用仓库既有先例 `packages/core/session/src/retained-events.ts`（此前下线 qwen-code、pi、opencode、codex 采纳能力时建立）：**声明保留、生产者删除**。本次把 `xingchen/dispatch-progress` 与 `a2a-seat` 的声明迁入该文件，并就地复刻 `XingchenSpecialistId` 与 `CommandId` 两个类型（`CommandId` 不直接从 `@deepseek-ai/dsh-commands` 导入，因为该包依赖 `dsh-session`，会成环；`Branded<'CommandId'>` 与原定义是同一名义类型）。

`packages/session/session-format-v5-to-v6/src/extension-identities.ts` 的冻结词汇表保持不动——它描述已发布 V5 格式，不随当前词表增删。

## 保留数据的实测

对 `/home/asus/.dsh/sessions` 下 36 个 zstd 压缩会话日志解压扫描：`xingchen/dispatch-progress` 0 次、`a2a-seat` 0 次、`"backend":"pi"` 0 次；`xingchen` 字样出现在 9 个文件的会话头 `agentPreset: "xingchen-qiming"` 与历史系统提示词中。

- `agentPreset` 是会话头的自由字符串，读取端只校验类型，不校验取值；客户端 `restoreBlank` 对 `agent-preset/not-found` / `agent-preset/invalid` 有回退到默认预设的处理（`packages/client/ui-workspace/src/client/navigation.ts:305`）。
- `AgentBackend = 'dsh' | 'pi'` 是持久化头字段的联合类型，本次**保留不改**：删掉 `'pi'` 会让含该值的头无法通过校验。删除 Pi 循环后，这类会话仍可读，但无法按 `pi` 后端恢复（仓库内无此类数据）。

## 实施范围

删除：三个包目录、`presets/xingchen-qiming.patch.yml`、`presets/pi.patch.yml`、`docs/subsystems/xingchen.{md,zh.md,i18n.yaml}`。

清理：`apps/cli`、`bundle/web-app`、`client/ui-chat`、`client/ui-polish`、`python/sdk-runtime` 的依赖；`tsconfig.base.json` 与 `tsconfig.host.json` 的别名与项目引用；`scripts/plugin-entry-existing-exports.ts`、`scripts/product-package-policy.ts`、`scripts/run-gates.ts`、`vitest.config.ts` 的清单；`scripts/gen-cordis-catalog.ts` 与 `scripts/gen-doc-graphs.ts` 的节点映射。

客户端：`ui-chat` 删除三处 `xingchen/dispatch-progress` 折叠分支与 `dispatchProgress` 辅助；`ui-conversation` 删除 `DispatchProgress` 类型与两处 `liveProgress` 字段；`ui-tool` 删除对 `liveProgress` 的读取；`GenericCommandCard` 不再渲染 live 文本。历史会话中的该事件由既有的 unmatched fallback 渲染为 `unknown` 节点，不会报错。

## 复发预防

- 删除任何写入过持久化事件的包之前，先查 `docs/persistence-catalog.md` 与 `packages/core/session/src/known-event-types.ts`；若事件未标 `ignorable`，声明必须迁入 `retained-events.ts`。
- 判断包是否「上游实现」用 `git cat-file -e upstream/master:<path>/package.json`，不要看提交历史。
- 批量删除本地化键后必须核对每份字典的键数：以行尾引号判断多行字符串边界的脚本会误删紧随其后的单行条目。

## 关联

- 规格页：[remove-xingchen-pi.md](../specs/remove-xingchen-pi.md)
- 星辰设计历史：[xingchen-multi-agent.md](../entities/xingchen-multi-agent.md)（`status: superseded`）
- Pi 后端记录：[pi-backend-implementation.md](pi-backend-implementation.md)
- 保留声明：[retained-events.ts](../../../packages/core/session/src/retained-events.ts)
