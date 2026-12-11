---
kind: upgrade-guide
description: A2A 全栈、五个包、deploy/a2a 启动器与 stack:* 脚本已删除。
---

# A2A 全栈已删除

[English](guide.md) | 中文

## 变更

本 fork 不再提供 Agent-to-Agent 支持。删除的已发布包：`@reachforstar/dsh-a2a`、`@reachforstar/dsh-a2a-host`、`@reachforstar/dsh-a2a-status`、`@reachforstar/dsh-tool-a2a` 与 `@reachforstar/dsh-client-ui-a2a-status`。`deploy/a2a` 联调栈、`stack:up` / `stack:down` / `stack:status` 脚本、组合中的 `a2a-host` / `a2a-status` / `ui-a2a-status` 条目，以及模型工具 `a2a_peers` 与 `a2a_send` 一并移除。

历史会话仍可读取。`a2a-seat` 是已持久化的消息来源种类；会话读取端按「未知来源种类原样保留」处理，不会拒绝该行。

## 迁移

1. 从 `cordis.yml` 或 bundle patch 中删除 `a2a` 条目，包括 `peers` 配置以及任何 `a2a-host` / `a2a-status` 客户端条目。
2. 从部署环境中删除 `DSH_A2A_PORT` 与 `DSH_A2A_API_KEY`。
3. 从清单中删除对五个包名的依赖，然后运行 `pnpm install`。
4. 用你自己的进程管理替换 `pnpm run stack:up`、`stack:status` 与 `stack:down`；`deploy/a2a` 已不存在。
5. 确认迁移完成：`rg "dsh-a2a|dsh-tool-a2a|deploy/a2a"` 在部署文件中无结果，且 `pnpm run build` 成功。
