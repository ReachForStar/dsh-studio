---
title: 删除星辰路由与自研 Pi 后端
type: spec
tags: [删除, xingchen, pi-agent-loop, subagent-pi, 包下线]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 删除星辰路由与自研 Pi 后端

## 问题陈述

仓库同时承载两套自研的模型编排能力：星辰（`@reachforstar/dsh-xingchen`，四星域角色 + A2A 路由）与自研 Pi 后端（`@deepseek-ai/dsh-pi-agent-loop`、`@reachforstar/dsh-subagent-pi`）。用户要求下线这两套能力，只保留上游自带的 Pi LLM 适配器（`@deepseek-ai/dsh-llm-pi-ai`）。

保留判据来自用户：**Pi 包按来源区分**——上游实现保留，自研实现删除。核实结果：

| 包 | 上游是否存在 | 结论 |
| --- | --- | --- |
| `packages/xingchen/xingchen` | 否 | 删除 |
| `packages/core/pi-agent-loop` | 否 | 删除 |
| `packages/subagent/subagent-pi` | 否 | 删除 |
| `packages/llm/llm-pi-ai` | 是 | 保留 |

`llm-pi-ai` 内含一个 fork 自研扩展（「修复无内置目录网关的运行期模型解析」：为既无内置目录、又未列 `models` 的路由按运行期端点读取 `/models`）。该扩展留在上游包内，不属于本次下线对象。

## 验收标准

- 成功：`git grep` 不再命中 `@reachforstar/dsh-xingchen`、`@deepseek-ai/dsh-pi-agent-loop`、`@reachforstar/dsh-subagent-pi` 的依赖或导入；三个包目录不存在。
- 成功：`pnpm install` 后 `pnpm-lock.yaml` 不再列出这三个 workspace 包，且安装不报缺失依赖。
- 成功：`pnpm run typecheck`（5 门禁）与 `pnpm run lint` 通过。
- 成功：`pnpm run test` 全量通过（在调用者默认环境下，不额外设置 `LC_ALL`）。
- 成功：`pnpm run test:docs` 与 `pnpm run build:check` 通过。
- 成功：`dsh` 启动入口仍可用——被删包只从 profile/bundle 组合中移除，不留下悬空的插件引用（`verify-cordis-config` 通过）。
- 失败样例：只删目录但保留 `apps/cli/package.json` 的依赖声明，导致 `pnpm install` 报 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`。
- 失败样例：删除包后 cookie 配置仍引用其插件名，Loader 在启动时抛出「找不到插件」。
- 失败样例：删除 `xingchen` 包后未把 `xingchen/dispatch-progress` 与 `a2a-seat` 迁入保留声明，导致含这些记录的历史会话无法读取（本机 36 个会话日志实测均未出现，但读取规则不因本机数据而放宽，见「设计决策」）。

## 设计决策

### 会话事件词汇的处置

`xingchen/dispatch-progress` 已登记在**已发布 V5 会话格式的词汇表**中（`docs/persistence-changes/2026-10-03-session-format-v5.schema.json`），且 `packages/session/session-format-v5-to-v6/src/extension-identities.ts` 的 `RELEASED_V5_EVENT_TYPES` 冻结保留它——该文件描述已发布格式，不改。

当前构建的 `packages/core/session/src/known-event-types.ts` 是**生成物**，从全仓 `SessionEventMap` 声明聚合而来；`packages/session/session-format-v3-to-v4/src/validation.ts:79` 对「不在当前词汇表且未标 `ignorable`」的事件抛 `SessionFormatUnsupportedMigrationError`，而 `xingchen` 的写入点从未传 `ignorable`。

因此采用仓库既有先例 `packages/core/session/src/retained-events.ts` 的做法：**声明保留、生产者删除**。把 `xingchen/dispatch-progress` 与消息来源 `a2a-seat` 的声明迁入该文件，`XingchenSpecialistId` 与 `CommandId` 就地复刻（`CommandId` 不直接从 `@deepseek-ai/dsh-commands` 导入，因为该包依赖 `dsh-session`，会成环）。

本机 `/home/asus/.dsh/sessions` 的 36 个会话日志解压后实测不含该事件与 `a2a-seat`，但保留声明不以本机数据为条件：读取规则面向所有使用者。

`AgentBackend = 'dsh' | 'pi'` 是持久化头字段的联合类型，同样保留不改——删掉 `'pi'` 会让含该值的头无法通过校验。删除 Pi 循环后这类会话仍可读，但无法按 `pi` 后端恢复。

### 保留 `llm-pi-ai`

该包是上游的 `dsh-llm-deepseek` 设计验证孪生，删除会在下次合并上游时被带回并产生冲突。用户判据为「上游实现保留」，故保留，包括其内部的 fork 运行期端点目录扩展。

## 验证方式

`git grep` 反向依赖清零 → `pnpm install` → `pnpm run typecheck` → `pnpm run lint` → `pnpm run test` → `pnpm run test:docs` → `pnpm run build:check`。环境：Node 24.22.3，调用者默认 locale。

## 关联

- 任务清单：[task-remove-xingchen-pi.md](../../../task_todo/task-remove-xingchen-pi.md)
- 相关记录：[星辰决策](../decisions/2026-09-19-xingchen-external-specialist-seats.md)、[pi 后端记录](../queries/pi-backend-implementation.md)、[合并策略](../decisions/2026-09-upstream-sync.md)
