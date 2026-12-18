---
title: Web 全量套件剩余失败修复
type: spec
tags: [测试, e2e, web, 合并回归]
created: 2026-12-17
updated: 2026-12-17
status: active
---

## 问题陈述

合并上游 0.3.0-rc.3 后，`test:web:ci` 仍有 14 个文件 / 23 项失败。失败混有三类原因：fork 关闭 telemetry 后上游采集断言失效；fork 自研 UI 与上游新增几何/文案断言不一致；可选插件 bundle 在测试 profile 中未按真实安装方式暴露客户端包。目标是让这些断言反映 fork 实际产品语义，并区分真实缺陷与环境限制。

## 验收标准

- telemetry 组：`feedback-release.e2e.ts`、`session-log-upload.e2e.ts` 在 replay 模式通过，且不靠跳过测试。
- fork UI 组：`settings-appearance`、`settings-group-dividers`、`stats-truncated-tooltip`、`chat-scroll-contract`、`schedule-phone`、`open-in-app-toolbar`、`forge-panel` 的断言与当前产品一致并通过。
- 反例：修改后仍出现 `expected [] to deeply equal [[...]]`、`expected true to be false`、`expected 32 to be less than 0.5` 等原始差异即不通过。
- 全量：`DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci` 只允许环境/已知限制项失败，其余必须通过；并发抖动项单独重跑必须通过。

## 设计决策

- telemetry 测试用专用 overlay 恢复 `deepseek-llm-api-extensions`、`session-log-deepseek`、`otel`、`session-telemetry-otel`，并禁用 fork 的 `no-telemetry`；不把产品遥测重新打开。[决策](../decisions/2026-09-upstream-sync.md)
- fork 自研 UI 的几何/文案断言按当前实现放宽或改写；不回退产品布局。
- `scaffold.ts` 为 fixture bundle 补齐其 `dsh.client` 依赖的 profile 软链，模拟 `dsh plugin add` 的安装结果；不修改产品加载逻辑。
- forge worktree 用例把 worktree 放到会话工作区内，避免 sandbox 把同级目录视为 prunable。

## 当前状态（2026-12-18）

- telemetry、settings、stats、chat-scroll、schedule、open-in-app、forge worktree 等聚焦重跑通过。
- `voice-setup`、`voice-input-cloud` 通过：两者前提都是「未登录用户」，本机 shell 的 `DEEPSEEK_API_KEY` 会让云端识别上报 ready，从而不出现设置对话框。`scaffold.ts` 新增 `deepSeekSignedOut`（遮蔽密钥但保持 DeepSeek 适配器禁用），两个用例改用它。
- 全量 `test:web:ci`：302 文件 / 1509 项，1263 通过 / 26 跳过；`agent-team-panel` 在并发下偶发失败，单独重跑 20/20 通过。
- `declared-reasoning` 的 WebKit 变体在 Tab 聚焦时挂起，属本机 WebKit 环境问题；该变体改为直接聚焦搜索框并跳过依赖 Tab 重置高亮的三条断言，Chromium 变体仍覆盖全部断言。见 [WebKit 下模型菜单 Tab 聚焦挂起](../queries/web-e2e-webkit-focus-scroll-hang.md)。

## 验证方式

- 每组聚焦重跑：`pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/<file>.e2e.ts`。
- 全量：`DSH_WEB_SNAPSHOT_WORKERS=8 pnpm run test:web:ci`。
- 类型检查：`pnpm run typecheck`；构建：`pnpm run build`。

## 关联

- 合并记录：[upstream-merge-2026-12-16.md](../queries/upstream-merge-2026-12-16.md)
- 任务清单：`task_todo/task-web-session-panel-full-suite.md`
