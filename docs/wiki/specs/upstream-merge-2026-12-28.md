---
title: 合并上游 0.4.0-rc.1（2026-12-28）
type: spec
tags: [合并, 上游同步, 冲突解决, 0.4.0-rc.1]
created: 2026-12-28
updated: 2026-12-28
sources: []
status: active
---

## 问题陈述

上游 `upstream/master` 自上一次合并（0.3.0-rc.4，`dsh-v0.3.0-rc.4` 发布合并）后推进 874 个提交到 `0.4.0-rc.1`（`dsh-v0.4.0-rc.1` 标签），vendor 升到 cordis 4.3.0。本仓库 `develop` 保留了 fork 自研能力（pi 后端、SQLite 帧式持久化、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、no-telemetry、CUA 平台扩展、Web 全量套件修复）。需要把上游改动合入 `develop`，冲突处保留 fork 语义，验证通过后推送 `me/develop` 与 `me/master`。

## 验收标准

- 合并提交有两个父提交（fork 侧与 `dsh-v0.4.0-rc.1` 标签），`git status` 无未解决路径，`git diff --cached --check` 无空白错误，全仓库无 `<<<<<<<`/`>>>>>>>` 冲突标记。
- `pnpm install` 成功，`pnpm-lock.yaml` 与 `package.json` 一致。
- 全部包版本对齐 `0.4.0-rc.1`（fork 自研包同版本，不残留 `0.3.0`）。
- `pnpm run typecheck`、`pnpm run build`、`pnpm run hygiene`、`pnpm run doc-sync`、`pnpm run test:docs` 全绿。
- 全量 `pnpm run test` 通过（允许既有的环境性跳过）。
- `DSH_WEB_SNAPSHOT_WORKERS=4 pnpm run test:web:ci` 0 失败（宿主 inotify 实例被其他应用占满，8 workers 并发时 hmr 监听报 `EMFILE`；4 workers 全量通过，hmr 相关用例单独复跑通过）。
- 成功例：`git merge-base --is-ancestor upstream/master HEAD` 为真，且 `git diff HEAD^1 --stat` 覆盖上游 5222 个变更文件的主要面。
- 失败例：任一冲突文件残留标记、任一门禁红、任一测试失败、版本号残留 0.3.0、`me` 远端未更新，均算未完成。

## 设计决策

- 冲突按来源取舍：上游改动采纳；fork 自研保留；双方都改的按双方意图合并。跨包 API 变更以「上游 API 为准、fork 调用点适配」处理。
- 生成物（lockfile、i18n 配对、目录清单、golden、快照）不手工合并，由对应生成脚本与 `pnpm install` 重生成。
- 新增门禁（doc ownership、默认产品隔离、包版本约束、快照 sidecar 唯一性、样式作用域门禁）按 fork 数据补齐，不登记削弱门禁的豁免。
- 上游 0.4.0-rc.1 的 vendor 升级（cordis 4.3.0）与本仓库 `vendor/` 同步过程按 `vendor/README.md` 执行。

## 验证方式

- 聚焦：受影响包的单元测试、Web e2e。
- 全量：`pnpm run test`、`DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci`。
- 门禁：`pnpm run typecheck`、`pnpm run build`、`pnpm run hygiene`、`pnpm run doc-sync`、`pnpm run test:docs`。

## 关联

- 上一轮：[upstream-merge-2026-12-18.md](upstream-merge-2026-12-18.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 任务清单：`task_todo/task-upstream-merge-2026-12-28.md`
- 记录：[upstream-merge-2026-12-28.md](../queries/upstream-merge-2026-12-28.md)
