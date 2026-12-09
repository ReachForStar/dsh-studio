---
title: 合并上游 upstream/master（2026-12-09，0.2.3-alpha.4）
type: query
tags: [upstream-merge, 0.2.3-alpha.4, session-store 拆分, 会话格式 v6, 客户端 React 19]
created: 2026-12-09
updated: 2026-12-09
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-09，0.2.3-alpha.4）

## 一句话状态

上游 `0.2.3-alpha.4` 已合入 `work/upstream-merge-1209` 并全部落定：158 个冲突按来源取舍清零，`typecheck` 五门禁、`build`、`test:docs` 21 项与各面聚焦测试全绿。

## 规模

- merge-base：上一轮 `0.2.3-alpha.3` 发布合并。
- 上游目标：`upstream/master`，即 `0.2.3-alpha.4` 发布合并。
- 737 个上游提交、643 个 fork 提交；`git merge-tree` 预演 988 个自动合并条目、158 个真实冲突（60 ts / 41 md / 29 yaml / 18 json / 7 tsx / 2 jsonl）。

## 本轮的核心结构变更：Session 实现拆到 session-store

上游把 `Session` 类、`SessionPreparation`、surface 折叠与日志校验整体移入新包 `@deepseek-ai/dsh-session-store`；`dsh-session` 只保留类型、纯函数与校验声明。fork 的手工取舍：

1. **`Session.append` 的 `ignorable` 选项随实现迁移**：`LogOnlyEventOptions` 形参与“消息类事件拒收该标记”的检查一并搬到 `session-store`，`dsh-session` 的 `Session` 接口声明同步放宽为 `[opts?: LogOnlyEventOptions]`。
2. **fork 自研的 `ignorable` 语义保留在 session-store**：`snapshotAppend` 与 `createAppendEvent` 增加 `isSurfaceEligibleType` 守卫，与上游 `pluginRecordOf` 的插件记录通道并存。
3. **子路径出口收敛**：`dsh-session/surface` 与 `dsh-session/fork` 不再导出，客户端与迁移测试改用包根或 `/types`；`retained-events` 的声明随类型面保留。
4. **`ctx.fs.remove` 保留**：上游 `FileSystem` 新增抽象 `remove`，fork 的 `removePath` 实现与 `localDisplayPath` 一起补回 `fs-local`，`RefusingFs` 测试替身补齐成员。

## 会话格式与持久化

- **`backend` 字段的物理行修复**：fork 把格式推进到 v6 后，`toHeaderLine` 会写 `backend`，但 V5 编码器把首行交给冻结的 V2 编码器，V2 校验拒收未知键（`format v2 header has unexpected field backend`），pi 后端会话因此无法落盘。按 V3 的既有做法在 V5 编码器剥离后再挂回，读侧同样还原；`fromHeaderLine` 补回 `backend` 元数据。
- **持久化格式引用**：`verify-persistence-formats` 要求 v0–v6 连续引用；重生成 `persistence-schema.json` 与目录后，用 `persistence-formats --write` 刷新三个事实文件即恢复。
- **迁移测试对齐当前代**：V3→V4、V4→V5 的测试把受测产物头降到该边的目标版本，再用当前代的 `SessionHeader` 采用；`replaySessionFixture` 取代直接 `Session.fromRestore`。

## 客户端与 React 19

- **类型回退映射删除**：`tsconfig.base.json` 里 fork 旧版为沙箱回退写的 `react`/`react/jsx-runtime` 路径映射指向 `@types/react@18`，与全仓 React 19 冲突且让打包把 `.d.ts` 当运行时模块解析。删除映射后采用 workspace 解析。
- **`RefObject<T>` 放宽为 `RefObject<T | null>`**：React 19 的 `useRef<T>(null)` 返回可空引用，钩子签名（`useModalLayer`、`useDismissOnOutsidePointer`、`useHoverMarquee`、`useAnchoredMaxHeight`、`useMenuSubmenu`、`useViewportHighlighting` 等）与调用方一起放宽。
- **会话宽度控件**：fork 的「顶部滑动条」组件在上一次合并中被上游的拖拽手柄替换，而样式仍是 `.widthSlider`；本轮恢复 fork 的滑块实现与端到端推导口径（变量写在会话主体上），并保留上游新增的 `end reserve` 注册与按需过渡。

## 文档门禁的清偿

- `verify-md-links`：上游笔记引用的 `ci-workflow.spec.ts`、`ci.yml` 在 fork 已删除，改为文字描述。
- `verify-type-equiv`：`docs/subsystems/session.md` 的 `Session` 声明块补上 `LogOnlyEventOptions`。
- `verify-translation-pairing`：重录本轮改动过的 26 个英文/中文配对；`cua-bundle` 的链接目标按对侧对齐。
- `verify-doc-budgets`：为容纳上游新增的 Coding standards 段，`AGENTS.md` 与 `docs/testing.md` 各压缩一处措辞。

## 验证与覆盖范围

`pnpm install`、`pnpm run typecheck`（5 门禁）、`pnpm run build`（10 门禁）、`pnpm run test:docs`（21 门禁）全绿；`packages/core`（1432 项）、`packages/api` + 工作区 + 文件系统 + 沙箱（2775 项）、`packages/client` + 三个实验客户端包（18890 项，forge 需 `LC_ALL=C`）、`packages/session` 等十二组（18242 项）全部通过。

## 关联页面

- [合并上游策略](../decisions/2026-09-upstream-sync.md)
- [上一轮记录](upstream-merge-2026-11-29.md)
- 规格页：`docs/wiki/specs/upstream-merge-2026-12-09.md`
