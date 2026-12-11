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

## 数据面：实测后决定不保留词汇

`xingchen/dispatch-progress` 与消息来源 `a2a-seat` 都是已发布会话格式的一部分。写入点 `agent.session.append('xingchen/dispatch-progress', {...})` 未传 `ignorable`，读取端对「不在当前词汇表且未标 `ignorable`」的事件抛错。

仓库对这类情况有先例 `packages/core/session/src/retained-events.ts`（下线 qwen-code、pi、opencode、codex 采纳能力时建立）：声明保留、生产者删除。**本次不采用**——该能力从未被使用过，为不存在的数据背一份词汇没有对象。

对 `/home/asus/.dsh/sessions` 下 36 个 zstd 压缩会话日志解压扫描的结果支持这个判断：`xingchen/dispatch-progress` 0 次、`a2a-seat` 0 次、`"backend":"pi"` 0 次。`xingchen` 字样只出现在 9 个文件的会话头 `agentPreset: "xingchen-qiming"` 与历史系统提示词里；`agentPreset` 是自由字符串，读取端只校验类型，客户端 `restoreBlank` 对不存在预设回退到默认（`packages/client/ui-workspace/src/client/navigation.ts:305`）。

代价：若别处存在含这些记录的日志，读取会以未知必需事件被拒。这是有意的取舍。

`packages/session/session-format-v5-to-v6/src/extension-identities.ts` 的冻结词汇表保持不动——它描述已发布 V5 格式，不随当前词表增删。

## 删除 `AgentBackend` 的 `'pi'`

`AgentBackend` 是会话头持久化字段。Pi 循环删除后该取值无法实现，故一并删除：

- 当前构建的类型与写入校验只接受 `'dsh'`：`packages/core/session/src/types.ts`、`validation.ts`、`packages/core/agent-loop/src/index.ts` 的配置校验。
- 两个存储后端的读取端同步收紧：JSONL 的 `isHeaderLine` 与 SQLite 的 zod schema 都不再接受 `'pi'`。
- 冻结的格式层（`session-format-v2-to-v3`、`v3-to-v4` 的 `'dsh' | 'pi'`）保持不动，它们描述已发布代际。
- `agent-loop` 中「委派到非默认后端」的分支随之不可达，与其 `delegateToRegistry` 和三篇测试一并删除。
- `@deepseek-ai/dsh-agent-preset-registry` 的 `backend?: string` 透传保留：预设仍可声明后端，只是当前只有 `'dsh'` 合法。

## 实施范围

删除：三个包目录、`presets/xingchen-qiming.patch.yml`、`presets/pi.patch.yml`、`docs/subsystems/xingchen.{md,zh.md,i18n.yaml}`。

清理：`apps/cli`、`bundle/web-app`、`client/ui-chat`、`client/ui-polish`、`python/sdk-runtime` 的依赖；`tsconfig.base.json` 与 `tsconfig.host.json` 的别名与项目引用；`scripts/plugin-entry-existing-exports.ts`、`scripts/product-package-policy.ts`、`scripts/run-gates.ts`、`vitest.config.ts` 的清单；`scripts/gen-cordis-catalog.ts` 与 `scripts/gen-doc-graphs.ts` 的节点映射。

客户端：`ui-chat` 删除三处 `xingchen/dispatch-progress` 折叠分支与 `dispatchProgress` 辅助；`ui-conversation` 删除 `DispatchProgress` 类型与两处 `liveProgress` 字段；`ui-tool` 删除对 `liveProgress` 的读取；`GenericCommandCard` 不再渲染 live 文本。历史会话中的该事件由既有的 unmatched fallback 渲染为 `unknown` 节点，不会报错。

## 复发预防

- 删除任何写入过持久化事件的包之前，先查 `docs/persistence-catalog.md` 与 `packages/core/session/src/known-event-types.ts`，并解压实扫本机会话日志确认事件是否真的存在过：存在就迁入 `retained-events.ts`，从未使用过就让它随包消失。
- 判断包是否「上游实现」用 `git cat-file -e upstream/master:<path>/package.json`，不要看提交历史。
- 收缩 `AgentBackend` 这类持久化枚举值时，当前构建的类型与写入校验可以收紧，冻结的格式层（`session-format-v*-to-v*`）必须保持原样。
- 批量删除本地化键后必须核对每份字典的键数：以行尾引号判断多行字符串边界的脚本会误删紧随其后的单行条目。

## 关联

- 规格页：[remove-xingchen-pi.md](../specs/remove-xingchen-pi.md)
- 星辰设计历史：[xingchen-multi-agent.md](../entities/xingchen-multi-agent.md)（`status: superseded`）
- Pi 后端记录：[pi-backend-implementation.md](pi-backend-implementation.md)
