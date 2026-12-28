---
title: 合并上游 0.4.0-rc.1（2026-12-28）
type: query
tags: [合并, 上游同步, 冲突解决, 0.4.0-rc.1]
created: 2026-12-28
updated: 2026-12-28
sources: []
status: active
---

## 问题

上游 `upstream/master` 自上一次合并（0.3.0-rc.4，上一次合并 `dsh-v0.3.0-rc.4`）后推进 874 个提交到 `0.4.0-rc.1`（标签 `dsh-v0.4.0-rc.1`），vendor 升到 cordis 4.3.0。本仓库 `develop` 保留了 fork 自研能力（pi 后端、SQLite 帧式持久化、A2A、xingchen、remote SSH/SFTP、ui-polish、Excalidraw、paper-reader、no-telemetry、CUA 平台扩展与 Web 全量套件修复），需要在保留这些能力的前提下完整合入上游改动。

## 根因

常规上游同步，无单一缺陷。冲突来源包括：packages 目录重排与删除（含 `agent-tool-presentation`）、`package.json` 版本与依赖变化、上游新 API 与 fork 调用点不一致、生成物（lockfile、i18n 配对、目录清单、持久化记录、快照 sidecar 与 golden）被两端同时改动，以及上游删除 fork 仍依赖的 DOM 标记与样式规则。

## 解法

- **包清单与版本**：446 个冲突 `package.json` 用三方 JSON 合并（`version` 取上游，保留 fork 侧依赖与字段），随后把 fork 自研包版本统一升到 `0.4.0-rc.1`；删除上游已删除的 `packages/core/agent-tool-presentation`；`pnpm install --no-frozen-lockfile` 重生成 `pnpm-lock.yaml`。
- **Agent 与后端**：`packages/core/agent` 取上游 `AgentFactory.start(request)` 单入口，并重新接入 fork `backend` 多工厂（`factories` Map、`DEFAULT_AGENT_BACKEND`、`setFactory(factory, backend)`、`requireFactory(backend)`）；`pi-agent-loop` 改为实现 `start(request)` 并补 `wake()`，xingchen 与相关测试跟随适配。
- **会话持久化**：以上游 `reserveDeletion` / `capabilities` 设计为准重写 SQLite 后端（`capabilities()` 返回 `{delete: true}`，`SqliteSessionDeletionReservation` 处理 Trace 删除或委托 JSONL），JSONL 侧取上游实现；`workspaceRegistry.deleteSession` 采用上游「删整棵会话树」语义，`workspace-controller` 对外保持 `{deleted: boolean}` 并映射新错误码。
- **工作区文件**：`workspace-files` 以上游只读 `WorkspaceLocation` / `authorizeLocation` / `prepareWrite` 结构为底，重接 fork 的 `write`、`writeBytes`、`delete`（delete 仅本地 host，`lstat` 缺失报 `workspace-file/not-found`）。
- **工作区控制器依赖**：补回 `@deepseek-ai/dsh-session-persistence` 到 `peerDependencies` 与 `devDependencies`，修复 Web 启动时 workspace-controller 动态导入失败（表现为 hmr Web e2e 等待首页文案超时）。
- **客户端与 UI**：以上游重构为底合并 fork 能力：`ui-sidebar-documentpreview` 接回上游 `locationOf` 并保留 fork 写入流程，`ui-sidebar-files` 按上游 target/hostId 合并删除流程，`ui-plugin-manager` 合并 CuaDriverSetup 与上游 slot，`ui-reference` 取上游、`ui-workspace`/`ui-tool` 合并；`packages/client/modules` 将纯闭包算法拆到 `src/chunk-closure.ts`，目录读取留在 `index.ts` 私有 `syncChunkClosure`。
- **宽度滑块与轨迹视图**：上游移除了 `TrajectoryView` 的 `data-conversation-composer-overlay` 标记，导致 fork 的宽度滑块隐藏规则失效并在 Trajectory 视图露出；恢复该标记以保留 fork 行为；`composer-tab-geometry.e2e.ts` 的宽度手柄用例改为验证滑块在 Trajectory 隐藏、回到 Chat 显示，并保留工具栏不被标签栏遮挡断言。
- **生成物重生成**：`gen-tool-catalog` 增补 fork 的 ssh/excalidraw/a2a 工具条目与 imports 后重生成 `docs/tool-catalog.md`，并按上游中文节 + fork 中文节重建 `docs/tool-catalog.zh.md`；执行 `gen-cordis-catalog`、`gen-client-catalog`、`gen-plugin-packages`、`gen-doc-graphs`、`gen-persistence-catalog`、`gen-cordis-api`、`gen-cordis-inspect-catalog`；`verify-translation-pairing --write --all` 重记双语配对；`persistence-formats --write` 刷新历史格式，按当前 schema 重生成 `2026-12-03-session-origin-rewind` 持久化记录。
- **快照**：`snapshots/` 冲突统一取上游或删除，按新 schema 重生成会话与 Web 快照；`compaction-recovery` 等场景改为引用 `agent-instructions` 的 `tool-schemas.expected.json` 以通过 corpus 唯一性约束；5 个 compaction 场景因 fork 工具集与 SSH 提示词抬高 token 估算，按 `resolveCompactSpec` 重新标定 `contextWindow`/`thresholdRatio`（输出预留 9922、答复截断 12170、摘要余量 9922、摘要缩短 12500、模型切换 9922）；`hook-codex-promptsubmit-block` 删除上游不存在的本地 oracle 文件。
- **Web 套件修复**：刷新 plugin-manager / plugin-config 实验插件 golden（新增 fork 浏览器自动化与计算机操作行）以及 creation-recommendations、official-subagent-bundle、ptc-round、standalone-string-editor 的会话 pin（`todo_write` 描述保留 fork 的轮末回写纪律）；`document-preview` Office 场景按 fork 多查看器菜单断言 `[data-document-viewer-menu]` 数量为 1；`settings-appearance` 末组字体边框按上游实际布局断言 0；`web-fetch-transport-failure` fixture 的 `HttpFetchLimits` 补 `allowedHosts`/`blockedHosts` 并恢复被错误刷新污染的快照（此前缺字段导致 `Cannot read properties of undefined (reading 'some')`）。
- **门禁数据补齐**：不登记削弱门禁的豁免，按语义修代码或数据：`verify-no-unknown-casts` 基线按「HEAD ∪ 当前扫描」重建；`rescope-vendor` 为 LiveShare 的 cordis 产品词补通用跳过项；清理 `plugin-entry-existing-exports` 的 fork 导出；命名空 catch；服务 key `remote.ssh`/`remote.a2a` 改为 `remote:ssh`/`remote:a2a`；`docs/subsystems/persistence{,.zh}.md` 补齐上游 `SessionHeaderMeta.backend` JSDoc 并通过 type-equiv；文档链接指向已删除 workflow 的引用改为目录或 `scripts/run-gates.ts`。

## 涉及模块

- `packages/core/agent`、`packages/core/pi-agent-loop`、`packages/api/session-controller`、`packages/api/workspace-controller`、`packages/api/workspace-files`、`packages/workspace/workspace`
- `packages/session/session-persistence*`、`packages/fs/tool-excalidraw`、`packages/client/modules`、`packages/client/ui-*`（trajectory、conversation、polish、plugin-manager、sidebar-files、sidebar-documentpreview、theme、workspace、tool）
- `packages/web/web-fetch-http`、`packages/todo/tool-todo`、`packages/experimental/webhook`、`snapshots/session/*`、`snapshots/web/*`
- `scripts/gen-tool-catalog.ts`、`scripts/persistence-changes.ts`、`scripts/persistence-snapshot.ts`、`scripts/rescope-vendor.ts`、`docs/tool-catalog*.md`、`docs/subsystems/persistence*.md`

## 复发预防

- 生成物冲突不手工拼接：先按来源取一侧或改生成器源码，再执行对应生成脚本与 `pnpm install`；`docs/tool-catalog.zh.md` 这类由脚本重建的双语页要在生成器里保留 fork 条目。
- `package.json` 新增跨包 import 时同步补齐 `peerDependencies`/`devDependencies` 并重跑 install；运行时动态导入失败会在 Web 启动日志中报 workspace-controller 导入错误。
- 上游删除 DOM 标记或样式前先查 fork 客户端测试与 e2e golden 是否依赖该标记（本轮 `data-conversation-composer-overlay` 即属此类）；合并后先 grep fork 自研 CSS 选择器对应的标记。
- 快照 sidecar 遵循 corpus 唯一性：借用其他场景的 `tool-schemas.expected.json` 时用 `toolSchemasSource`，不要保留重复副本；fork 新增工具会抬高 token 估算，compaction 场景按 `resolveCompactSpec` 重算阈值，禁止直接 refresh 固化失败会话。
- 手写 JS fixture 构造 TypeScript 必需字段的 limits 时要补齐新字段（如 `allowedHosts`/`blockedHosts`），不能依赖 schemastery 默认值；快照 refresh 前先确认失败是预期行为变化，避免把运行期异常录进 fixture。
- 超大合并提交触发 safe-guard/预提交 staged 检查的 `git cat-file --batch` 64 MiB `ENOBUFS` 时，按目录拆分提交而非放行拦截：保持 `docs/` 与代码在合并提交内（翻译配对校验依赖 index 中的 docs 文件），把 `snapshots/`、`apps/web`、`apps/desktop` 放到紧随其后的同步提交。

## 验证

- 安装与门禁：`pnpm install --no-frozen-lockfile` 成功；`pnpm run typecheck` 5/5、`pnpm run build` 10/10、`pnpm run hygiene` 36/36、`pnpm run doc-sync` 43/43、`pnpm run test:docs` 22/22、`pnpm run lint` 均通过。
- 会话快照：`pnpm run test:snapshot` 4 个文件通过 / 3 项跳过；307 项通过 / 3 跳过 / 0 失败（含 `web-fetch-transport-failure` fixture 补字段后按 fork 工具集重录）。
- 全量单元测试：`pnpm run test -- --maxWorkers=12` 覆盖 3649 个通过文件 / 24 跳过，75534 项通过 / 1 项既定期望失败 / 245 跳过 / 0 失败。默认 24 并发受宿主后台负载影响曾出现两轮各 1–2 项超时抖动：已把 `client-ui-worktree` 两处 `expect.poll` 上限调到 10s，`client-ui-forge` 的 `panel-revisit` 单独与降并发复跑均通过。
- Web 全量：宿主其他桌面应用占用了约 103–118 个 inotify 实例（`fs.inotify.max_user_instances=128`），8 workers 并发时 hmr 监听报 `EMFILE` 并令依赖实时插件切换的用例失败（单独复跑通过）；改用 `DSH_WEB_SNAPSHOT_WORKERS=4 pnpm run test:web:ci`，303 个文件通过 / 3 跳过，1291 项通过 / 25 跳过 / 0 失败。期间修复的确定性竞态：`plugin-manager` 等紧凑布局属性/宽度过渡稳定后再测量、`markdown-inline-code-links` 等右侧栏宽度过渡结束后再抓快照、`agent-team-panel` 菜单对齐轮询放宽到 10s。
- 合并提交与推送：两父合并提交 `chore(merge): 合并上游 0.4.0-rc.1` 保留 fork 侧与 `upstream/master`（`dsh-v0.4.0-rc.1`）；因 staged 检查 64 MiB 缓冲限制（全量暂存 74.8 MiB 报 `ENOBUFS`），`snapshots/`、`apps/web`、`apps/desktop`（14.3 MiB）放入紧随其后的 `chore(merge): 同步合并后的 Web、桌面与快照`。`master` 快进到同一提交，`me/develop` 与 `me/master` 已推送且 `git ls-remote me` 与本地一致。

## 关联

- 规格：[upstream-merge-2026-12-28.md](../specs/upstream-merge-2026-12-28.md)
- 上一轮：[upstream-merge-2026-12-18.md](upstream-merge-2026-12-18.md)
- 决策：[2026-09-upstream-sync.md](../decisions/2026-09-upstream-sync.md)
- 相关：[snapshot-baseline-debt-repair.md](snapshot-baseline-debt-repair.md)、[todo-list-lifetime-and-status.md](todo-list-lifetime-and-status.md)
