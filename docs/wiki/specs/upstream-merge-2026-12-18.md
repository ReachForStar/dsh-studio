---
title: 合并上游 0.3.0-rc.4
type: spec
tags: [合并, 上游同步, 冲突解决]
created: 2026-12-18
updated: 2026-12-18
sources: []
status: active
---

## 问题陈述

上游 `upstream/master` 自上一次合并（0.3.0-rc.3）后推进 73 个提交到 0.3.0-rc.4。本仓库 `develop` 在其之上保留了 fork 自研能力（CUA 迁入 builtin、SQLite 帧式后端、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、no-telemetry、Web 全量套件修复）。需要把上游改动合入，冲突处保留 fork 语义，并把结果推送到 `me`。

## 验收标准

- 合并提交成功，冲突全部解决，无遗留 `<<<<<<<` 标记。
- `pnpm run typecheck`、`pnpm run build`、`pnpm run hygiene`、`pnpm run test:docs` 全绿。
- 全量 `pnpm run test` 通过（允许既定期望失败与跳过）。
- `DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci` 通过（0 失败）。
- 成功例：`git diff --cached --check` 无空白错误，`git status` 无未解决路径。
- 失败例：任一门禁红、任一测试失败、`git diff --cached` 含冲突标记，均算未完成。

## 设计决策

- 冲突按来源取舍：上游改动采纳；fork 自研保留；生成物（golden、快照、目录清单）一律重生成；双语配对以英文生成块为准重排。
- 上游搬迁 builtin 能力时，fork 的平台扩展随新宿主走，并同步登记 `DEFAULT_PRODUCT_EXPERIMENTAL_PACKAGES`。
- 版本号随上游 0.3.0-rc.4 对齐；`pnpm-lock.yaml` 由 `pnpm install` 重生成。
- 上游新增门禁（doc ownership、默认产品隔离、包版本约束、快照 sidecar 唯一性）按 fork 数据补齐。

## 验证方式

- 聚焦：受影响包的单元测试与 Web e2e。
- 全量：`pnpm run test`、`DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci`。
- 门禁：`typecheck`、`build`、`hygiene`、`doc-sync`、`test:docs`。

## 关联

- 上一轮：[upstream-merge-2026-12-16.md](../queries/upstream-merge-2026-12-16.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 任务清单：`task_todo/task-upstream-merge-2026-12-18.md`
- 记录：[upstream-merge-2026-12-18.md](../queries/upstream-merge-2026-12-18.md)

## 完成状态

- 合并提交（`chore(merge): 合并上游至0.3.0-rc.4`）。
- 验证全绿：typecheck 5/5、build 10/10、test 通过、hygiene 全绿、doc-sync 43/43、test:docs 22/22、test:web:ci 通过。
- session format 回退到 V4：保留 `backend`、`assistant/peer-message`、`side`/`rewind` 等 fork 增补，删除 V5/V6 迁移包与历史记录，快照与持久化目录按 V4 重生成。
