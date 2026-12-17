---
title: 合并上游 upstream/master（2026-12-16，0.3.0-rc.3）
type: query
tags: [upstream-merge, 0.3.0-rc.3, cua-builtin, sqlite-fork-backend, chat-snapshot, doc-gates]
created: 2026-12-16
updated: 2026-12-16
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-16，0.3.0-rc.3）

## 一句话状态

上游 `0.3.0-rc.3` 已合入 `develop`：149 个冲突按来源取舍清零，依赖重装、`typecheck`、`build`、`doc-sync`、`hygiene`、`test:snapshot` 全部通过，全量 `pnpm run test` 仅剩两处并发超时（单独重跑通过）；已推送 `me/develop`。

## 规模

- merge-base：上游 `0.3.0-rc.1` 发布合并；fork 侧上一轮合并之后有 4 个自研提交。
- 上游目标：`upstream/master` 的 `0.3.0-rc.3` 发布合并，355 个上游提交。
- 冲突：149 个文件（`UU` 101、`UD` 37、`DU` 10、`AU` 1），集中在上游新门禁文档、快照 sidecar、CUA 包搬迁、SQLite 持久化与客户端统计。

## 本轮已定的取舍

1. **CUA 跟随上游迁入 builtin 列表**：上游删除 `packages/experimental/cua-bundle`，把 Computer Use 改为 `packages/bundle/web-app/cua.patch.yml` 的 builtin 组合。fork 的 Linux `cua-driver-native` 作为 `cua-runtime` 组内一行迁入该补丁（`inject: [cuaEnabled]`、`disabled: platform !== 'linux'`），web-app 补 `optionalDependencies`；该实验包登记进 `DEFAULT_PRODUCT_EXPERIMENTAL_PACKAGES`，否则 `constraints` 与 `verify-default-product-isolation` 都会拒绝默认产品引用实验包。`cua-platform.spec.ts` 改为在所有平台提供 `cuaEnabled`，并新增 Linux native 的加载/关闭断言；`native-linux.e2e.ts` 改为展开 `cua.patch.yml` 的 runtime group。
2. **SQLite 持久化保留 fork 的 frame/traces 设计**：上一轮合并已选择不采纳上游的 rows/derived-table 重写；本轮把上游 rc.3 的 `parentSource.continuation` 与 `checkForkSource`（`SESSION_FORK_INHERITED_COUNT_MISMATCH`）合入 fork 的 `sqlite.ts`／`jsonl` 实现，`createFork` 只编码 continuation 后缀（共享前缀仍由 `insertTrace` 引用父段），并同步测试到 `continuation` 形状。上游的 `derive.spec`／`rows.spec` 未恢复。
3. **客户端统计跟随上游删除 `ChatSnapshot.legacy`**：`StatsPills.tsx` 与 ui-polish `StatsFloat.tsx` 改从 `ChatSnapshot.order`／`nodes` 与 `AssistantChatData.finalNode` 读取用量、模型与结算时间；fork 的子智能体用量汇总（`useSessions`／`sessionId` 与 `subagentUsage`）重新接回，并保留 `stats.dialog.subagents` 行。`chat-stats` 测试改为新的 `props(values, over)` 形状并重写子智能体用例。
4. **上游新增门禁的 fork 清偿**：`verify-doc-ownership` 要求补齐 fork 包与四个自研分组的 README 链接；`verify-default-product-isolation`／`constraints` 要求实验包登记与包版本对齐（`pi-agent-loop`、`session-format-v4-to-v5`、`session-format-v5-to-v6` 升到根版本）；`check-workspace-constraints` 的移动包残留构建目录（已迁走的 cua*、app-cast、frame-forwarding 残壳目录）清理后通过。
5. **生成物与双语配对统一重生成**：`docs/{config-catalog,persistence-catalog,persistence-schema,capability-seams}`、`docs/tool-catalog`、`pnpm-lock.yaml`、`tsconfig.base.json`、`tsconfig.host.json` 取上游后重跑生成器；`verify-translation-pairing --write` 重记受影响配对。`capability-seams.zh.md` 不能只取上游：需保留 fork 的 `ctx.a2a`／`ctx.a2aHost`／`ctx.xingchen`／`ctx.sshSftp` 行与节点，并把 `cua`／`app-cast`／`frame-forwarding` 链接改到新包路径；配对门禁要求中英 mermaid 块与表格行序一致，故以英文生成块为准重排中文块与行序。
6. **authored 快照的提示词差异改由本地 sidecar 承担**：上游新增 `progress-updates` 段落与 Excalidraw persona 后，sdk/headless 的提示词不再一致；`preset-session-resume`、`subagent-agent-preset` 等改用本地 `system-prompt.expected.md`（并把三个相同 headless 提示词收敛到 `subagent-no-message-tool` 一个源），`compaction-recovery`／`compaction-output-reserve` 与 `subagent-tool-filter` 的工具 schema 同理；否则 `session-snapshot-corpus` 的唯一内容门禁失败。保留 `compaction-recovery/tool-schemas.expected.json` 作为规范源，使 `rescope-vendor` 的既有清单仍能读取。
7. **fork 的 apply_patch 默认关闭保留**：`base/cordis.patch.yml` 仍设 `tool-fs.applyPatch: false`；该轮上游把 base 的 telemetry `mode` 改为字面量 `FEEDBACK_ONLY`（launcher 后置覆盖），fork 的 `no-telemetry` 行仍 `disabled: true`，测试随之改为字面量断言。

## 合并引入并已修复的缺陷

| 位置 | 现象 | 修法 |
| --- | --- | --- |
| `packages/client/ui-chat/src/client/chat/StatsPills.tsx` | 客户端编译报 `ChatSnapshot.legacy` 不存在 | 改从 `nodes`/`order` 与 `finalNode` 读取；重接 fork 子智能体汇总 |
| `packages/client/ui-polish/src/client/StatsFloat.tsx` | 同上，窗口折叠与消息成本都依赖 legacy | 新增 `ChatNode` 遍历、`windowStats(chat)` 与 `messageCosts(ChatNode[])` |
| `packages/fs/tool-excalidraw/package.json` | Web 构建产物启动报 `Cannot find package '@deepseek-ai/dsh-error'` | 补 `peerDependencies`／`devDependencies`（HarnessError 属 peer-required 导出） |
| `packages/bundle/web-app/cua.patch.yml` | `verify-default-product-isolation` 拒绝实验包 | 登记 `DEFAULT_PRODUCT_EXPERIMENTAL_PACKAGES`，Linux 原生行只在 `cuaEnabled` 时挂载 |
| experimental 下已迁走的 cua*、app-cast、frame-forwarding 残壳目录 | `constraints` 报「expected a package here」 | 删除只剩构建残留的空壳目录 |
| `apps/web/tests/sidebar-right.e2e.ts` | fork 的文件行删除按钮让 `button` 选择器命中两个元素，guide 数从 2 变 3 | 选择器排除 `[data-files-delete]`，guide 计数改为 3 |
| `apps/web/tests/expected/stats-paged-history/ui.expected.md` 等 | 统计控件的 golden 仍按旧版渲染 | 用 `DSH_SNAPSHOT=refresh` 重录受影响 Web golden |

## 验证

- `pnpm install`：503 workspace 项目成功。
- `pnpm run typecheck`：5/5 通过。
- `pnpm run build`：10/10 通过（先 `pnpm run clean` 清掉移动包残留，否则 Web 客户端模块表出现重复工厂）。
- `pnpm run doc-sync`：44/44 通过；其中 CLI help 在 `all_proxy` 为 SOCKS 时要 `env -u all_proxy -u ALL_PROXY`，属本机环境。
- `pnpm run hygiene`：34/34 通过。
- `pnpm run test:snapshot`：330 通过 / 2 跳过。
- 全量 `pnpm run test`：3565 个文件通过 / 24 跳过；74,665 项通过 / 1 项既定期望失败 / 259 跳过；2 项在并发下超时（`client-ui-forge/panel-revisit`、`tool-ssh/tools`），单独重跑均通过，属本机并发抖动（见[全量套件并发抖动](full-suite-concurrency-flakes.md)）。
- 聚焦单元测试：会话持久化、session-controller、agent/agent-loop/pi-agent-loop、ui-chat、ui-polish、bundle（base/sdk-preset/web-app）、official-bundles、computer-use、xingchen、a2a、remote、subagent-pi、desktop tests：651 个文件 / 12,004 项通过。
- Web（安装项目自带 Playwright 浏览器后）：`built-boot`、`plugin-manager`、`question-composer`、`workspace-management`、`stats-paged-history`、`sidebar-right`、`subagent-conversation`、`settings-chrome` 通过；`session-panel-layout` 仍按 fork 已废弃的宽度拖拽条定位，属 fork 既有 test debt（源实现已改为宽度滑块），未在本轮改动。

## 复发预防

- **上游搬迁 builtin 能力时，fork 的平台扩展要迁到新宿主，同时登记实验包例外**：删掉的旧 bundle 不再复活；默认产品引用实验包必须同时改 `DEFAULT_PRODUCT_EXPERIMENTAL_PACKAGES`，否则两道门禁一起红。
- **移动包后先 `pnpm run clean` 再 `pnpm run build`**：旧 `lib/` 残留会让客户端模块表出现重复工厂，表现为大量 Web 测试在 1 秒内失败而非断言差异。
- **共享 sidecar 的唯一性门禁要求一个规范源**：多个 headless 场景的 prompt/schema 完全相同时，只保留一个本地 sidecar，其余用 `systemPromptSource`／`toolSchemasSource` 指向它；被 `rescope-vendor` 固定读取的路径要选为规范源，破坏它会在 vendor 检查里先报 ENOENT。
- **`capability-seams` 的中文侧不能整体取上游**：fork 的服务和包必须手工补回；配对门禁比较的是 mermaid 代码块与链接序，不是文本翻译。

## 关联

- 规格：[upstream-merge-2026-12-16.md](../specs/upstream-merge-2026-12-16.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 上一轮：[upstream-merge-2026-12-13.md](upstream-merge-2026-12-13.md)
- 并发抖动：[full-suite-concurrency-flakes.md](full-suite-concurrency-flakes.md)

## 合并后的 Web 全量套件修复（2026-12-17）

- `session-panel-layout`、`navigation-panes`、`markdown-wide-table`、`composer-tab-geometry` 仍按已移除的 `data-width-handle` 定位；改为操作 `[data-conversation-width-slider] input[type="range"]`，并同步更新统计条高度与 Composer 几何断言。
- WebWorker 预览：`pi-ai` stub 增补 `envApiKeyAuth`/`createProvider`/`openAICompletionsApi` 的元数据实现，`assert`、`crypto.getCiphers/getHashes`、`process.cpuUsage/memoryUsage` 补齐，`kafka-detect` 的本地 `require` 改名；预览 profile 禁用 Node-only 的 SSH/A2A host 行。
- `ui-polish` 统计浮层由 fixed 改为 composer dock 內联项并固定 `order: 0.5`，避免遮挡 Composer/侧栏动作按钮，也消除浏览器间 DOM 顺序漂移。
- A2A 工具从 base 全局迁入标准/Creator/PTC 预设（minimal 不暴露），并补齐 bundle 依赖；Office 预览注册顺序调整到内置 DOCX/PPTX 之前，保留原生实现作为查看器菜单备选。
- 原 `upstream` 演进留下的旧 v5/v6 快照由当前 v4 内容转换生成，保留旧世代；CUA、PTC、官方子代理与继承 schedule 快照恢复当前行为。
- 全量 `test:web:ci` 完成：302 文件，1242 通过 / 23 失败 / 26 跳过。剩余失败集中在 fork 关闭 telemetry 的 feedback/session-log 上传测试、fork 自研 UI 与上游新增断言的差异（settings、voice、forge、schedule、toolbar）及个别并发/WebKit 项，未在本轮强行改产品行为。

## Web 全量剩余失败修复（2026-12-17 第二轮）

- telemetry 组：新增 `apps/web/tests/fixtures/feedback-release.overlay.yml`，`scaffold.ts` 的 `telemetryPatch` 改为显式启用；`feedback-release`、`session-log-upload` 恢复采集断言并通过（feedback golden 按 `DSH_SNAPSHOT=refresh` 重录）。
- fork UI 断言：settings 行数、字体分隔线、stats 浮层指针、chat-scroll 大输入折叠、schedule 窄栏留白、open-in-app 移动端工具栏、forge worktree 分支标记按当前实现适配；`forge-panel` 的 worktree 改放到会话工作区内，避免 sandbox 将同级 worktree 当作 prunable。
- `scaffold.ts` 为 fixture bundle 补齐 `dsh.client` 依赖的 profile 软链，模拟真实插件安装；`replay-round-trip` 系统提示按 fork 的 Excalidraw 段落更新。
- 全量 `test:web:ci`：302 文件、1509 项，1260 通过 / 26 跳过；并发抖动项 `agent-team-panel`、`browser-device-profiles` 单独重跑通过。剩余 3 项：`voice-setup`、`voice-input-cloud`（可选 voice bundle 的客户端 UI 在测试 profile 仍未挂载）与 `declared-reasoning` WebKit 超时，登记为阻塞。
