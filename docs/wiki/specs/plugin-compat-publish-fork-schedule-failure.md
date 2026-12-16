---
title: fork 定时工作流 plugin-compat-publish 每日失败
type: spec
tags: [ci, github-actions, fork]
created: 2026-12-16
updated: 2026-12-16
status: active
---

# 问题陈述

fork（ReachForStar/dsh-studio）从上游继承的 `.github/workflows/plugin-compat-publish.yml` 含 `schedule` 触发（每天 03:17 UTC）。其 `prune-previews` job 调用上游内部 action `deepseek-harness/deepseek-harness-check/plugin-compat@master`，该 action 仓库对 fork 不可访问，运行在 6 秒内失败于 action 解析步骤，已连续多日（12-14 至 12-16）报红。fork 不在 harness 包上跑 CI，此定时任务在 fork 上无意义。

# 验收标准

- 成功：fork 上 `plugin-compat-publish` 工作流处于禁用状态，次日 03:17 UTC 后不再产生新的失败运行记录。
- 失败边界例：禁用后如仍有新 scheduled 运行产生，判定修复无效。
- 约束：不修改 `.github/workflows/plugin-compat-publish.yml` 文件本身（避免与上游合并冲突），仅做仓库设置层面的禁用。

# 设计决策

禁用（`PUT /actions/workflows/<id>/disable`）优先于改文件加仓库条件：后者每次合并上游 master 都可能产生冲突，且 fork 不维护该文件。

# 验证方式

- `gh api repos/.../actions/workflows/<id>` 确认 state 为 `disabled_manually`。
- 次日检查 `gh run list` 无新增 scheduled 失败（受 cron 时间限制，本回合以 state 验证为准，运行层面留待次日观察）。

# 关联

- queries/plugin-compat-publish-fork-schedule-failure.md
