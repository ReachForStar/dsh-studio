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

## 环境性失败的修复（同日追加）

全量 `pnpm run test` 暴露 6 项失败（首轮另记的一项未再复现），均不是合并引入，但已全部修掉：

1. **`os.tmpdir()` 与 `/tmp` 重合**（`packages/experimental/environment` 三项）：`writableRoots` 把 `/tmp` 与 `os.tmpdir()` 并进一个去重集合，本机两者都是 `/tmp`，于是「workspace 的父目录只读」这一拒绝目标落进了允许范围。`sandbox.spec.ts` 改为按去重后的集合断言；`daemon.spec.ts` 与 `loader-composition.spec.ts` 的拒绝目标改到检出内的 `tmp/` 暂存目录（策略从不允许的位置），`daemon.spec.ts` 的守卫目标改到平台临时目录（策略必然允许的位置）。
2. **`new URL(...).pathname` 不解码中文路径**（`vendor/im/adapter-qq` 三项）：仓库路径含中文时，金样目录被拼成 `%E9%A1%B9%E7%9B%AE` 而找不到文件。`tests/mount.ts` 改用 `fileURLToPath`，它按 URL 规范解码。主检出同样复现，说明与合并无关。

修复后 `pnpm run typecheck`、`pnpm run lint` 全绿，`packages/experimental/environment`、`environment-local`、`vendor/im` 三组 1327 项通过。

### 第二轮：调用者环境依赖的四类失败（同日追加）

在未设 `LC_ALL=C`、未清 `NoDefaultCurrentDirectoryInExePath` 的默认环境下，全量测试另有 6 个文件 / 8 项失败，根因都是测试或产品把宿主环境当默认值：

3. **Git 诊断文案被本地化**（`packages/experimental/client-ui-forge` 三项、`sandbox-policy-git` 一项、`worktree/removal` 两项）：断言写英文（`fatal: …`、`working trees containing submodules cannot be moved or removed`、`permission denied`），实际输出是中文（`致命错误：…`）。根因在 `packages/experimental/worktree/src/process.ts` 的 `GIT_ENV` 没有锁 locale，而同一服务产出的错误消息正被引用；此处补 `LC_ALL: 'C'`，与 `packages/experimental/client-ui-forge/src/git.ts` 既有做法一致。两个测试 harness 的 `git` 助手（`packages/experimental/worktree/tests/harness.ts`、`packages/experimental/sandbox-policy-git/tests/harness.ts`）与 `sandbox.spec.ts` 的 `confined` 助手也显式传 `LC_ALL: 'C'`。
4. **Windows 候选依赖宿主变量**（`packages/subprocess/subprocess-local/tests/spawn-runner.spec.ts` 一项）：`resolveWindowsExecutable` 有一个可注入的 `currentEnv` 参数，用例不传时读 `process.env`；宿主若设了 `NoDefaultCurrentDirectoryInExePath`，断言里的 `C:\target\bash.com` 两个候选就不出现。用例改为显式传 `{}`，同时保留同测试内「设了该变量就跳过 cwd 搜索」的断言。

另有 `packages/a2a/a2a/tests/server.spec.ts` 一项是并发负载下的断言竞态：受拒 webhook 的三帧各自上报 `onError`，用例在首条上报后立即断言投递总数为一帧（实为三帧）。改为先等三帧到齐、三条上报到齐再断言，单独复跑与全量复跑均通过。

四类共 9 项修复后，上述六组在默认环境下全部通过；`pnpm run typecheck` 五门禁与 `pnpm run lint` 保持全绿。

### 第三轮：文件就绪等待的抖动（同日追加）

默认环境下的第二次全量测试只剩 1 项失败：`packages/experimental/environment-local/tests/loader-composition.spec.ts` 的「dispose 结束执行进程」用例。`vi.waitFor` 只重试断言失败，回调里 `readFile` 抛出的 `ENOENT` 会立即结束等待；宿主负载高时子进程写出 pid 文件会超过默认 1 秒。该用例改为把读取失败折算成未就绪并重试，超时放宽到 30 秒。`packages/experimental/environment-ssh/tests/bootstrap.spec.ts` 有一处同样形态（`readFile` 直接位于 `waitFor` 回调内、无重试），一并加同样的折算。两文件分别 9 项与 63 项通过。

## 关联页面

- [合并上游策略](../decisions/2026-09-upstream-sync.md)
- [上一轮记录](upstream-merge-2026-11-29.md)
- 规格页：[upstream-merge-2026-12-09.md](../specs/upstream-merge-2026-12-09.md)
