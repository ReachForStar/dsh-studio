---
title: 合并上游 upstream/master（2026-11-29，0.2.3-alpha.3 未完成）
type: query
tags: [upstream-merge, 0.2.3-alpha.3, 进行中, 客户端聚合面, sqlite]
created: 2026-11-29
updated: 2026-11-29
sources: []
status: draft
---

# 合并上游 upstream/master（2026-11-29，0.2.3-alpha.3 未完成）

## 一句话状态

上游 `0.2.3-alpha.3`已合入工作区但**未提交**：500 个冲突全部解决、依赖已重装、Host 聚合 typecheck 通过；客户端聚合面（`tsconfig.client.json`）仍有 227 个类型错误，合并停在 `MERGE_HEAD` 未落定。

## 规模与基线

- 基线：`develop` 上一轮收尾提交，与 `me/develop` 一致。
- merge-base：上一轮合并提交（alpha.2 发布合并）。
- 上游：1150 个提交、6033 个改动文件；与 fork 重叠 802 个文件，冲突 500 个（其中 369 个 `package.json`）。

## 已完成的取舍

1. **369 个 `package.json` 用 3-way JSON 合并**：`version` 与依赖段取上游，fork 新增依赖并入；只有根 `scripts.dsh` 保留 fork 的产物面启动，符合[启动器产物面](../decisions/2026-09-24-launcher-artifact-plane.md)。
2. **生成物取上游**：`docs/*-catalog.*`、`docs/persistence-schema.json`、`slot-catalog.ts`、`api-catalog.ts`、`pnpm-lock.yaml`。
3. **fork 自研保留**：`ctx.fs.remove`（服务定义 + `fs-sandbox`/`fs-local`/`fs-ssh` 三处覆写 + helper 的 `fs.remove` 分发）、`workspaceFiles` 的写入与删除、`openView` 槽位、cua 的 `serviceUnavailable`、Linux 桌面外壳与图标说明、永久删除会话文案、todo 投影跨轮次语义、`session-persistence-sqlite` 整体（v5）。
4. **上游改动采纳**：`origin: 'side'`（`SessionOrigin` 与 `CreateAgentOptions.meta` 同步扩展）、`ToolsService.schemas()` → `getAll()`、`writeBytes` 的 `data` 命名与 8 MiB 上限、update channel 默认 `stable`、`@deepseek-ai/dsh-tool-executor-*` → `dsh-tool-registry-*` 改名（19 个文件跟随）。

## 剩余工作

- 无剩余阻塞项。
- **`session-persistence-sqlite` 未采纳上游重构**：上游 alpha.3 把该包重写为「frame 缓冲 + 冷存储 + 派生层」，fork 的 v5 格式实现完整覆盖了旧结构，本轮先整体保留 fork 版本以保持可实现性。后续需把 v5（版本号 5、`backend` 头字段、`delete`）移植到上游新结构上，否则该包持续落后一个重构。

## 本轮完成的关键修复

- **客户端入口迁移**：`@deepseek-ai/dsh-client-ui-{slots,primitives,dockkit}` 的根说明符改为 `/client` 子路径（36 个文件），一次性消掉 227 个类型错误中的 179 个。
- **`RefObject<T | null>` → `RefObject<T>`**：上游 React 19 类型下 `RefObject<T|null>` 不能赋给 JSX `ref`，27 个文件统一收窄；需要写入 `.current` 的位置改用 `MutableRefObject`。
- **`writeBytes` 契约统一**：`data` 命名、`fs`/`fs-sandbox`/`fs-ssh`/SSH helper 四处对齐，fs-local 去掉重复实现。
- **会话来源 `side`**：`SessionOrigin`、`CreateAgentOptions.meta.origin`、V2/V5 物理头校验与 SQLite v5 codec 一起放宽，`sessionFormatCatalog` 的旧断言同步。
- **生成物重建**：`gen-tool-catalog`（清掉三个改名遗留的空目录）、`gen-persistence-catalog`、`gen-cordis-catalog`（补回 fork 的映射表：`SshPty*`、`WorkspaceFileWriteGuard`、`a2a`/`a2aHost`/`sshSftp`/`xingchen` 服务页、`ssh/*` 事件域、`a2aStatus` 豁免）。
- **React 19 对齐**：`ui-a2a-status`、`ui-ssh`、`ui-paper-reader`、`ui-polish` 的 `react`/`react-dom` 由 `^18` 改到 `^19.3.1`（此前 `ui-a2a-status` 单独解析到 React 18，测试渲染即报「older version of React」）。

## 上游行为变更与 fork 测试的对齐记录

合并后一批 fork 测试描述的是旧行为，逐条按上游新契约改写（不是放宽断言）：

| 位置 | 旧断言 | 新行为 |
| --- | --- | --- |
| `client/tsdown.client.ts` | `asyncChunkRequirePlugin(id)` | 参数是入口文件名 `entryFileName`；传包名会让入口内联判定永不命中，上游新增的 chunk 依赖测试全红 |
| 同上 | `dsh-css-global-inline` 用 `bareCssPath` 绕过 exports | 先用 `resolveStylesheet`，仅在其抛错时回退到包根解析（`@excalidraw/excalidraw/dist/prod/index.css` 未在 exports 中导出） |
| `ui-conversation` 宽度控制 | `<input type="range">` 滑块 | 上游改为指针拖拽手柄 `[data-width-handle]`，测试改按手柄与 `resolveContentWidth` 钳制断言 |
| `ui-polish` 的 Excalidraw 与 SSH 面板 | 读 `body[data-ds-dark-theme]` | 改为读 `useTheme` 标准属性（`active.colorScheme`），插件 `inject` 增加 `theme`；`verify-theme-attributes` 禁止特性插件命名该属性 |
| `experimental/worktree` 沙箱 | 工作树里 `git commit` 被拒 | 上游组合 `sandboxPolicyGit`，把仓库 Git 管理目录加入可写根；测试改为断言该授权与离开工作树后撤销 |
| `apps/desktop` 更新通道 | 默认 `nightly` | 默认 `stable`，nightly 需显式 `DSH_DESKTOP_UPDATE_CHANNEL` |
| `llm-pi-ai` provider 行 | 无 `models` 即报 `resolves no models` | fork 的端点目录发现让「给了 api + baseURL 但没列 models」延迟解析，不再报错 |
| `scripts/im-persistence` | 用当前 `SESSION_FORMAT_VERSION` 喂 v4 编码器 | 发布版 v4 读取用 v4 头，当前读取用 `encodeCurrentHeader`（fork 是 v5） |
| `experimental/webworker-runtime` 夹具 | 提交 v4 会话文件 | 重新按当前生成器生成 `session.v5.jsonl` 与 projection cache |

## 合并后才暴露的两处缺陷

- **根 `package.json` 残留改名前的依赖**：`devDependencies` 里同时留着 `@deepseek-ai/dsh-tool-executor-native`、`dsh-tool-executor-ptc` 与改名后的 `dsh-tool-registry-*`。`pnpm install` 在包已删除后报 `ERR_PNPM_WORKSPACE_PKG_NOT_FOUND`，`verify-repository-references` 连带变红。原因是 369 个 `package.json` 用 3-way 脚本合并时，根清单取「双方并集」，而改名的两侧条目名字不同、没有被识别成同一个键。
- **快照夹具里的未解决冲突标记**：`snapshots/session/subagent-multi/writer.1.expected.jsonl` 合并后仍带 `<<<<<<<`/`=======`/`>>>>>>>`，被 `git diff --cached --check` 拦下。冲突扫描只看 `git diff --diff-filter=U`，漏掉了「文件已 add 但内容含标记」这一类。

复发预防：合并脚本对 `dependencies` 段要按**改名映射**归一化后再取并集；提交前对全量暂存区跑一次 `git diff --cached --check`，不要只看未合并项。

## 环境依赖（不是代码缺陷）

- 本机 Node 必须是 `^24.22.3`（`nvm install 24` 得到 24.22.3）；低版本会让 `environment-*` 系列报 `ENVIRONMENT_SSH_NODE_UNSUPPORTED`。
- Git 输出语言必须是英文：`LANG=C LC_ALL=C`，否则 `client-ui-forge` 的工作树断言匹配不到 `fatal:` 文案。
- `experimental/liveshare`、`ptc-runtime-node`、`a2a`、`client/ui-paper-reader` 有若干按 30 秒/计时器断言的用例，全量并发下偶发超时；单独运行均通过，上游同样如此。

## 复发预防

- **不要用命令输出重定向写文件**：`git show <ref>:<path> > file` 会把工具渲染后的内容写进文件（标识符被改写、文件被截断）。整份取文件一律 `git checkout <ref> -- <path>`。
- **`package.json` 冲突要脚本化**：368/369 只差版本号与依赖段，3-way JSON 合并脚本（版本与依赖取上游、其余按单侧变更取舍、双改逐条上报）远快于人工。
- **`verify-md-links` 会抓住「上游文档引用 fork 没采纳的代码」**：`session-persistence-sqlite` 保留 fork 实现后，上游的冷存储笔记与升级指南指向不存在的锚点与文件；处理是删掉整篇笔记（它记录的是未采纳的能力）并去掉两处深锚点，同时在合并页记下这项差异。
- **批量「并集」合并有风险**：把两侧冲突块直接拼接会产生重复标识符与不配对的花括号（本次在 `plugin-entry-existing-exports.ts`、`ui-chat/contract/slots.ts`、`ssh/helper-runtime.spec.ts` 三处踩到），并集后必须立刻跑一次聚合 typecheck。

## 关联页面

- [合并上游策略（2026-09）](../decisions/2026-09-upstream-sync.md)
- [上一轮合并（2026-11-18）](upstream-merge-2026-11-18.md)
- [会话格式代际](../concepts/session-format-generations.md)
- [fork 自研包的门禁红项清单](fork-gate-debt.md)
