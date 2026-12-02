---
title: 五路并行清零重复度（jscpd 87 → 0，2026-12-02）
type: query
tags: [重复度, jscpd, 重构, 并行, 子智能体, 门禁, 插件入口]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 五路并行清零重复度（jscpd 87 → 0，2026-12-02）

## 问题

`pnpm run duplication`（jscpd，`.jscpd.json`：`minTokens 60`、`minLines 6`、`mode mild`，忽略 `**/tests/**`）在 `master` 上长期红：87 个克隆块分布在 35 组文件对里，横跨会话格式迁移、文档预览、客户端面板、文件系统与后端传输五个域。`exitCode: 1` 让它成为 `pnpm run duplication` 单跑时的硬失败项，也是[门禁红项清单](fork-gate-debt.md)里唯一没有按文件登记豁免的存量债务。

## 做法：五路并行 + 序列合并

五个子智能体各在一个 git worktree 上工作（`/data/f/项目/dsh-worktrees/lane1..5`，分支 `refactor/dup-*`，全部从同一个 `master` 提交拉出），文件集互不重叠，`pnpm install --frozen-lockfile --offline` 各自装好依赖：

| 路 | 范围 | 起始块 |
| --- | --- | --- |
| L1 | `session/session-format-v3-to-v4` ↔ `session-format-v4-to-v5` | 33 |
| L2 | `client/ui-paper-reader` ↔ `client/ui-sidebar-documentpreview`（含 docx/pptx、image/video） | 13 |
| L3 | `client/ui-polish` / `ui-chat` / `ui-a2a-status` / `ui-ssh` / `ui-workspace` / `api/workspace-controller` | 16 |
| L4 | `fs` / `fs-local` / `fs-sandbox` / `remote/fs-sftp` | 7 |
| L5 | a2a、llm、subagent、ssh/subprocess、cua-driver-mcp、tool-excalidraw、workspace-files | 18 |

每路自带验证要求：`pnpm run duplication` 里自己名下的块消失且不新增、受影响包 `vitest run` 全过、`build:artifacts` + `typecheck` + `lint` 实跑。父会话按 L1→L5 顺序 `git merge --no-ff`，每次合并后重跑 `build:artifacts`、`typecheck`、`lint` 与受影响包测试。

## 跨包共享实现的接入面（本轮最重要的结论）

三方约束必须同时满足，结论是**用包内「内部子路径」而不是插件根入口**：

1. **插件根入口不能新增值导出**。`scripts/verify-plugin-entry-exports.ts` 按 `docs/defensive-patterns/package-surface.md` 检查每个 `packages/<组>/<包>/src/index.ts`：插件入口只许导出 Loader 读的东西（`name`/`inject`/`Config`/`apply` 或服务类）与服务定义类。本轮 L5 把 `toError`/`raceAbort`/`watchFatalStreams`/`assertTaskText`、`uniqueModelIds`、`registerDrainingCommand` 放上三个插件的根入口，门禁立刻报出 6 条新增问题。改法：把它们搬进专门模块，用包内子路径出口对外（`@deepseek-ai/dsh-subagent/wire-support`、`@deepseek-ai/dsh-llm/discovery-listing`、`@deepseek-ai/dsh-commands/draining`），根入口的导出集合不变。`scripts/plugin-entry-existing-exports.ts` 只记录门禁引入前就存在的导出，新增项不能登记进去。
2. **`tsconfig.base.json` 的子路径别名要手写**。`gen-tsconfig-paths` 只生成裸包名别名，子路径别名写在其 `// BEGIN generated package aliases` 之前的手写区；生成器假定自己收尾 `paths`，手写条目必须放在 `BEGIN` 之前，否则产出非法 JSON。
3. **包间源码子路径引用会撞 composite 的 `rootDir`（TS6059/TS6305）**。跨包共享只有两种合法形态：包根新增导出（会触发第 1 条），或新增子路径出口——后者若指向 `lib/types/<file>.js`（tsc 产物面，`files` 里已有 `lib/types/**/*.js`）就无需额外 tsdown entry；若指向独立的 `lib/<name>.js` 打包产物，则要同时补 `package.json` 的 `files`、tsdown entry，并在 `scripts/check-workspace-constraints.ts` 的 `packageFileExtras` 登记，否则 `constraints` 报 `package.json files must be [...]`（L1 的 `lib/internal.js` 正是这样被报，补 `packageFileExtras` 后转绿）。

## 债务登记与清偿

`/* jscpd:ignore-start */`…`/* jscpd:ignore-end */` 只留给真正的不变量，且必须写一行技术事实注释：

- **SSH/SFTP 两个 provider 的 `spawnTerminal` 委托形状**（2026-12-02 已清偿）：基类当时只把 `spawnTerminal` 声明为抽象方法，取消组合与在途终端分配已在 `SubprocessRuntime` 里，剩余 16 行是两份完全相同的委托。清偿方式与判据见[后端与传输族排查页](jscpd-backend-duplication-clearance.md)：`spawnTerminal` 改成基类的具体方法、生产与测试替身只实现 `createTerminalSession` 钩子，两处 `jscpd:ignore` 随之删除。
- **`cua-driver-mcp` ↔ `ssh-remotes` 的 `ctx.connection` fetch 注册面**：两包都只是鸭子类型 `ctx.connection.fetch.register`，都不依赖 Host 的连接桥，形状相似属巧合。

## 子智能体超时的恢复手法

四个子智能体在 30 分钟上限处被终止（`Subagent timed out after 1800000ms`），但工作树里的改动都在。恢复流程：先 `git status` / `git diff --stat` 看清半成品，再在父会话里跑 `build:artifacts` 判定是否可编译，然后只把「未完成的那部分」交回子智能体（下发给它们时带 `options.timeoutMs` 加长上限）。两处由此暴露的问题都不是原来的推测：L2 的「回归」实际是基线里就存在的 flaky（`pdf-viewer.client.spec.tsx` 的 `ready()` 只等第一个画布），L5 的半成品则留下了 `SubprocessRuntime` 基类收敛的类型错误。

## 连带要重跑的门禁

重构改变行号，两个生成物门禁会同时变红，合并后必须重跑：

- `pnpm run gen-doc-graphs`（`docs/event-producer-consumer*.md` 的事件行号）
- `pnpm run gen-config-catalog`（`docs/config-catalog*.md` 的 Config 源行号）

## 验证

- `pnpm run duplication`：87 → **0 块**，退出码 0。
- `pnpm run build:artifacts`（8 门）、`pnpm run typecheck`（5 门）、`pnpm run lint`（0 错）在合并后的 `master` 上通过。
- 受影响 29 个包的测试：368 文件 / 6919 用例通过、17 跳过（一次全量重跑全绿；首跑有 1 项 flaky，重跑即恢复）。
- `pnpm run doc-sync`：42 通过 / 1 失败，唯一失败是既有的 `verify-persistence-changes`（需第 6 代会话格式，见[升代前置](persistence-history-fork-and-format-bump.md)）。
- `pnpm run hygiene`：失败门禁集合与合并前基线**完全相同**（publint、constraints、`verify-product-use`、`verify-client-packages`、`verify-locale-metadata`、`verify-no-unknown-casts`、`verify-empty-catch`、`verify-plugin-entry-exports`、vendor rescope、客户端消费者类型），其中 `no-unknown-casts` 与 `empty-catch` 的条目数比基线更少；基线对照方式是在本次改造前的 master 顶端（独立 worktree）上跑同一条命令。

## 复发预防

- 消除跨包重复前先判接入面：插件根入口只能读不能写新值导出 → 走包内子路径；子路径若指向打包产物，同步 `files`、tsdown entry 与 `packageFileExtras`。
- 合并重构后立刻跑 `gen-doc-graphs` 与 `gen-config-catalog`，不要等 `doc-sync` 报红才反应。
- 判断「新红项」必须拿基线对照，不要凭印象：同一提交的独立 worktree 跑同一条命令，再 diff 失败集合。
- `jscpd:ignore` 只用于不变量，注释写差异事实与消除它需要的改动，不写流程理由。
- 并行子智能体必须切分到文件集互斥；合并顺序固定、每次合并后重跑构建与类型检查，别把五路当一个大改动一次性验证。
