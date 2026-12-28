---
title: fork 上 plugin-compat-publish 定时任务每日失败（2026-12-16）
type: query
tags: [ci, github-actions, fork, schedule]
created: 2026-12-16
updated: 2026-12-16
sources: []
status: active
---

# fork 上 plugin-compat-publish 定时任务每日失败

## 问题

fork（`ReachForStar/dsh-studio`）的 Actions 每天出现一条红色失败：`plugin-compat-publish`，`schedule` 触发（cron `17 3 * * *`），6 秒内失败。连续发生于 2026-12-10、12-14、12-15、12-16。

## 根因

`.github/workflows/plugin-compat-publish.yml` 从上游继承，其 `prune-previews` job（事件名 `schedule`）调用上游内部 action `deepseek-harness/deepseek-harness-check/plugin-compat@master`。该 action 仓库属上游组织（`deepseek-harness`），fork 无权访问，runner 在 action 解析步骤即报：

```
Unable to resolve action `deepseek-harness/deepseek-harness-check`, not found
```

同一文件里其余 job（`publish` 等）由 `workflow_run` 触发，在 fork 上同样跑不了，只是平时不触发、不报红；每天必然触发的只有 schedule 一路。fork 不在 harness 包上跑 CI（见根 AGENTS.md），此工作流在 fork 上纯属噪音。

## 解法

仓库设置层禁用，而非删除文件或给 job 加仓库条件：

```sh
gh api repos/ReachForStar/dsh-studio/actions/workflows --jq '.workflows[] | select(.path==".github/workflows/plugin-compat-publish.yml") | .id'
# → 446801632
gh api -X PUT repos/ReachForStar/dsh-studio/actions/workflows/446801632/disable
# 验证 state → disabled_manually
```

不用删文件的理由：该文件来自上游，删除后每次合并 upstream/master 会把文件带回来（上游改动时更会产生 modify/delete 冲突），schedule 随之复活再报红。GitHub 的禁用状态按 workflow 路径存在仓库设置层，文件保留、永不运行，上游怎么合并都不受影响。

## 涉及模块

- `.github/workflows/plugin-compat-publish.yml`（prune-previews / publish / internal 三组 job）
- 仓库 Actions 设置（workflow id 446801632，state `disabled_manually`）

## 复发预防

- 合并上游后如发现该 workflow 状态被重置（GitHub 在 workflow 路径不变时保留禁用状态，但上游若改名/拆分文件则需重查），用 `gh api repos/.../actions/workflows` 查 state 复核。
- 同样引用 `deepseek-harness-check` 的 `plugin-compat.yml`（pull_request 触发）与三个 `Policy` 工作流在 fork 内开 PR 时也会因同一 action 失败；目前 fork 无内部 PR 流量，未报红，如后续出现同类失败按本页同法处理。

## 关联页面

- 规格页：[plugin-compat-publish-fork-schedule-failure.md](../specs/plugin-compat-publish-fork-schedule-failure.md)
