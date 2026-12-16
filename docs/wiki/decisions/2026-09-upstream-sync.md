---
title: 合并上游 upstream/master（2026-09）
type: decision
tags: [upstream-sync, merge, cordis, ssh, session-format]
created: 2026-09-17
updated: 2026-11-18
sources: []
status: active
---

# 合并上游 upstream/master（2026-09）

## 背景（现状与约束）

fork（ReachForStar/dsh-studio）自分叉点起有 99 个自研提交（pi 后端、SSH/SFTP、ui-polish、excalidraw、AMAX 网关、精简 CI），上游同期推进 1967 个提交（新 agent API、会话 v3 格式、能力接缝文档体系、双语配对门禁）。两侧都改动了 `packages/core`、`packages/api`、`packages/session`、`.github`、`docs/`，冲突 80 个文件。

约束：
- fork 自研功能必须保留；
- 上游非 fork 作者的改动必须整体采纳；
- 一手仓库只有一个 Host/Client TypeScript 程序，两侧的 `Context` 增广不能重复。

## 备选方案

| 方案 | 说明 | 取舍 |
| --- | --- | --- |
| 放弃 fork 特性、完全跟随上游 | 冲突最少 | 丢失 pi 后端、SSH/SFTP、ui-polish 等全部产品面，不可接受 |
| 保留 fork 分支、仅挑拣上游提交 | 无冲突 | 3576 个文件量级挑拣不可维护，且会持续落后 |
| 全量合并 + 按来源逐文件取舍 | 冲突集中、一次收敛 | 需要人工判定 80 个冲突文件与跨包 API 适配（本决策） |

## 决策（选定方案）

全量合并，冲突按**来源**取舍：fork 自研内容保留 fork 侧；上游改动取上游侧；双方都改的按双方意图合并。跨包 API 变更以「上游 API 为准、fork 调用点适配」处理。

关键取舍：

1. **`ctx.ssh` 让位给上游**：上游新增了同名的 SSH 连接服务（`packages/ssh/*`），与 fork 的 SSH/SFTP 接缝在同一 `Context` 上键冲突。fork 服务键改名 `ctx.ssh` → `ctx.sshSftp`，settings 命名空间、`ssh/pty/*` 事件名、工具名、Remote 命名空间 `ssh` 全部不变。详见 [SSH/SFTP 接缝](../concepts/ssh-sftp-seam.md)。
2. **会话 v3 头承载 `backend`**：上游 `SessionHeader` 已有 `AgentBackend = 'dsh' | 'pi'`，但 v2 物理头的已发布键集是冻结的。`session-format-v2-to-v3` 在 v2 校验前剥离 `backend`、在 v3 行上重新附加，`assertReleasedV3Header` 只对 v3 校验其取值。
3. **CI 只保留 fork 工作流**：fork 已放弃云端 CI，保留 `build-preview-cloudflare`、`expected-filenames`、`issue-policy`，另加上游新增且自包含的 `node-addon-system`（替代 `landlock-run`）。仅以 fork 已删除工作流为被测对象的 4 个 `scripts/*spec.ts` 一并删除。
4. **生成物冲突后重生成**：`docs/`、`*.i18n.yaml` 配对记录、lockfile 不经手工合并，改由 `gen-*` 脚本与 `verify-translation-pairing --write` 重新产出。
5. **`docs/wiki/` 排除双语配对**：fork 知识库（本目录）以中文维护，无英文对侧；在 `scripts/translation-pairing.manifest.json` 中以目录项 `docs/wiki/` 排除。

## 理由（决策依据）

- 冲突的可判定性：文件级来源归属比语义级猜测可靠；只有 80 个冲突文件需要人判断，其余 3400+ 文件自动跟随。
- 键冲突只能一方让位：单一 Host 程序无法同时存在两个 `ctx.ssh`；上游的 `ssh` 已被 `fs-ssh`/`subprocess-ssh`/`sandbox-ssh` 三个消费者依赖，改动面大于 fork 侧的两个消费者（`tool-ssh`、`host-ssh-remotes`）。
- 已发布格式不可变：v2 头键集由 `assertReleasedV2Header` 冻结，fork 字段只能作为 v3 的物理头增量，不能回填 v2。

## 后果（影响与后续）

- fork 会话记录的 `backend` 字段落位在 v3 物理头；旧 v2 日志的 `backend` 语义（无字段 = `dsh`）保持不变。
- fork 侧代码必须跟随上游 API：pi 后端改用 `agents.enter/announce`、`AgentSetup(ctx, agent)`、`SubprocessHandle.waitForExit(signal)`，`Inbox` 变为只读接口（见 [pi 后端](../entities/pi-backend.md)）。
- 已删除工作流的引用改为目录链接。
- 验证口径：`typecheck`、`build` 通过；`pnpm run test` 全量跑通到「仅剩本机环境抖动」；`pnpm run test:docs` 20 个文档门禁全绿。

## 上一轮合并（2026-09-05）的既有取舍

本轮沿用了同一条「按来源取舍」策略，上一轮留下的可复用先例：

- **lockfile 不手工合并**：取上游版后由 `pnpm install` 重新解析，找回 fork 新增依赖（`@reachforstar/dsh-host-ssh-remotes`、`ssh2` 等）。
- **生成物先取上游再重生成**：`docs/event-producer-consumer.*` 的英文侧由 `gen-doc-graphs` 重生成，中文侧手工对齐；`.i18n.yaml` 用 `verify-translation-pairing --write` 重记。
- **两侧都有有效改动的文件逐项合并**：如 `llm-pi-ai/tests/discovery.spec.ts` 同时保留 fork 的名称回退用例与上游的 enriched models/Anthropic/`data` 优先用例；并把冲突时被误丢的 fork 源码改动（`discovery.ts` 的 `model_name`/`title` 候选字段、缺 baseURL 时回退 `catalogProvider(provider).baseUrl`）补回。
- **平台风险已知**：`pnpm install` 会编译原生模块（`fs-ext` 等），Windows 需要本机 MSBuild 工具链，缺失则安装失败。

## 历史文档处理

fork 此前的逐日任务报告位于 `doc/`（11 份，2026-09-03 ~ 09-05）。本轮把它们按主题并入本 wiki 的查询页（[客户端栈迁移](../queries/fork-client-stack-migration.md)、[Web 修复与快照通道](../queries/fork-web-ui-repairs.md)、[pi 后端实现历程](../queries/pi-backend-implementation.md)）后删除该目录，避免与 `docs/wiki/` 形成两套知识源；原始文本保存在 git 历史中。

## 后续轮次：2026-10-27 合并上游（规模最高的一轮）

策略不变，新增两条取舍准则：

1. **上游把接口改成批量或加必需成员时，以 `typecheck` 作为主判据**。本轮 `tools.execute` 从单调用变批量、`Agent` 新增 `model: Model`、`AgentRegistry` 新增 `sessionProjections` 注入，都直接让 fork 自研包编译失败。这比快照差异更早暴露、定位更准，因此合并后先跑 `pnpm run typecheck`，再动快照。
2. **生成物的布局升级不能靠生成脚本自然产出**。上游把持久化 schema 从「schema 内联在 root/type 上」改为「顶层 nodes 表 + 摘要前缀键」，fork 的历史归档 `v4.schema.json` 仍是旧布局，`verify-persistence-formats` 报 `missing field nodes`。这类升级需要一次性重编码脚本（本轮把 63378 行压到 1036 行），而不是放宽校验或改历史数据。

本轮细节见 [合并上游（2026-10-27）](../queries/upstream-merge-2026-10-27.md)。

## 后续轮次：2026-10-29 合并上游

策略不变（全量合并、按来源逐文件取舍、生成物一律重生成），新增三条可复用判定：

1. **上游用「全覆盖表」约束新接口时，fork 自研面必须跟着补行**。本轮上游给 LiveShare 加了 `satisfies Record<RemoteEndpoint, ViewerEndpointClass>` 与同名 `AssertNever` 断言，fork 的四个 Remote 端点没有分类行就让 client 编译失败。这类约束比运行期拒答更早暴露，且报错直接指出缺哪些键；补行时按该表自身的分组语义选型（部署级诊断与写入类端点属 `owner-only`），不开新分类。
2. **上游记录的快照排在 fork 记录之后时，补后继记录而不是改上游记录**。上一轮遇到的是 fork 记录与上游记录分叉（改上游记录的 `previous`），本轮是上游新记录已成为某些根的 tip 且其快照不含 fork 来源种类——用 `persistence-changes --record <id> --decision same-version` 生成后继即可。两种形态的判定都只看门禁给出的每根 tip。
3. **环境前置是合并验证的一部分**。本轮实测确认三项必需条件：带 Node-API 头文件的 Node `>=24.9`（`using` 声明用例与 native 构建都依赖它）、git `>=2.36`（`git worktree list --porcelain -z`）、`LC_ALL=C`（多个用例断言 git 的英文报错前缀）。任一项不满就会造出大批「看起来像合并引入」的失败，先对齐环境再跑基线工作树对比。

本轮细节见 [合并上游（2026-10-29）](../queries/upstream-merge-2026-10-29.md)。

## 后续轮次：2026-10-30 合并上游

策略不变（全量合并、按来源逐文件取舍、生成物一律重生成），新增三条可复用判定：

1. **上游把「新增必要抽象成员」加进核心接缝时，fork 自研 provider 必须补齐实现，并借机把重复实现提成共享 helper**。本轮 `ctx.fs` 新增 `patchText`/`deleteFile`/`moveFile`，`fs-sftp` 缺实现直接让 typecheck 失败；补齐时发现 hunk 应用在 `fs-local` 与 `fs-sftp` 各有一份，遂提为 `@deepseek-ai/dsh-fs` 的 `applyPatchOrThrow`，同时抽出 `checkedFile`/`readEditable`/`mutateText` 收敛 provider 内部守卫，`duplication` 不因新代码上升。
2. **上游新增跨 profile 的一致性门禁时，用它的例外表登记 fork 的产品差异，不要让两侧组合趋同**。本轮 `desktop-tools.expected.e2e.ts` 比对 SDK 与 Desktop 的模型可见工具集，fork 的 SDK profile 有 ssh/sftp、Desktop 有画布工具；处理是逐条写入 `toolParityExceptions`（含 `standard` 与 `ptc` 两套）并说明理由，而不是把工具塞进另一侧改变产品面。
3. **上游删除包或工作流会在门禁里留下两处残骸，处理方式不同**：被删包在本机的构建残留目录（只有 `lib/` 与 `node_modules/`、无跟踪文件）会让 `constraints` 报「expected a package here」，核对后清除；被删工作流的断言型 spec（如 `cua-helper/payload.spec.ts` 读 `release-publish.yml`）要改成断言该工作流不存在，而不是恢复工作流。

本轮细节见 [合并上游（2026-10-30）](../queries/upstream-merge-2026-10-30.md)。

## 后续轮次：2026-11-12 合并上游（0.2.2-rc.2）

策略不变（全量合并、按来源逐文件取舍、生成物一律重生成），新增四条可复用判定：

1. **上游删除包时，fork 的依赖、tsconfig 引用与端点分类表要一起清**。本轮上游删掉 `api/account-controller` 与 `credentials/deepseek-account-platform`，留下的不是编译错误而是三处间接残骸：`web-app` 的 `workspace:*` 依赖让 `pnpm install` 直接失败、`api/remotes/tsconfig.host.json` 的 `path` 引用让 `gen-doc-graphs` 读不到 tsconfig、liveshare 的端点分类表里 `account/ackBonusNotified` 变成「表里有、生成映射里没有」的编译错误。判定口径：删包要同时核对 `package.json`、`tsconfig*.json`、全覆盖表与生成物。
2. **测试夹具的「最高代际即脚本来源」规则会让刷新自我固化**。fork 的逐个场景 v5 夹具在回放时被当作模型脚本来源，而上游重录只更新 v4，于是 `DSH_SNAPSHOT=refresh` 会把旧脚本（例如已删除的 `office-export-pdf` skill）再写一遍成 v5。正确顺序是先删该场景的 `session.v5.jsonl`，回放取上游的新 v4，再 refresh 生成 v5。
3. **上游新增的样式门禁会成片落在 fork 自研样式表上，按语义换 token 而不是登记豁免**。本轮两条门禁（只用别名 token、滚动容器在 elevated 表面必须重绑滚动条）共报出 38 处裸色与 6 处 elevated 表面；做法是把裸色换成 `--dsw-alias-*`（含 `bg-mask-*` 遮罩、`label-on-color`），把 layer-2/3 背景换回 `bg-base`/`interactive-bg-*`，从而既不削弱门禁也不新增重绑规则。
4. **构建插件里认死的第三方内部名字会随依赖升级失效**。`asyncChunkRequirePlugin` 原先只匹配 `__toESM(require(...).default, 1)`；新 rolldown 改成 `require_rolldown_runtime.a(...)` 后构建失败。改为只匹配被助手包住的 `require("<chunk>")` 本身，不认助手名。

本轮细节见 [合并上游（2026-11-12）](../queries/upstream-merge-2026-11-12.md)。

## 后续轮次：2026-11-18 合并上游（0.2.3-alpha.2）

策略不变（全量合并、按来源逐文件取舍、生成物一律重生成），新增四条可复用判定：

1. **上游重构客户端域时，fork 自研客户端包的槽位要跟着换**。上游把设置页拆成 `settings.section` 与会话面板后，fork 的 MCP 设置从 `settings.plugins.tab` 改为独立分区；判断依据是同批删除的 `ui-settings-plugins`、`ui-settings-plugin-inventory` 与新 `settings.section` 用法。
2. **上游重写含 fork 插件的包时取上游再重接**。MCP 客户端整包取上游后，再把 fork 的 `pool.ts`、`resource-watch.ts`、`generation.adopt(lease)` 接回新监管器；fork 的 OAuth 实现随上游 `McpOAuthCredentials` 退役。
3. **上游新增的后端要移植到 fork 的格式代际**。SQLite 持久化按 v5 重编码（版本号、`backend` 头字段、V5 准入/关系校验），并补 `SessionPersistence.delete` 的 SQL 实现。
4. **合并提交的中途重排不能丢 `MERGE_HEAD`**。用 `git commit-tree` + `git update-ref` 重建双亲提交，不要先 `git reset` 再 `git commit`，否则合并关系断开、下一轮要重做全量合并。

本轮细节见 [合并上游（2026-11-18）](../queries/upstream-merge-2026-11-18.md)。

## 后续轮次：2026-10-15 合并上游

策略不变（全量合并、按来源逐文件取舍），差异在**判定口径**：本轮不再只凭「测试红灯」判断改动是否由合并引入，而是用 HEAD 的独立工作树跑同一批用例作基线，只有基线绿、合并后红的用例才算合并引入。新增的判定与修复记录见 [合并上游（2026-10-15）](../queries/upstream-merge-2026-10.md)。

## 后续轮次：2026-12-16 合并上游（0.3.0-rc.3）

策略不变（全量合并、按来源逐文件取舍、生成物一律重生成），新增五条可复用判定：

1. **上游把 experimental 能力搬进 builtin 时，fork 的平台扩展随新宿主走并登记例外**。上游删除 `cua-bundle`、把 Computer Use 改为 Web app 的 `cua.patch.yml` 后，fork 的 Linux `cua-driver-native` 必须作为该补丁 runtime group 的一行存在，并在 `DEFAULT_PRODUCT_EXPERIMENTAL_PACKAGES` 登记，否则 `constraints` 与 `verify-default-product-isolation` 一起拒绝默认产品。旧 bundle 不复活。
2. **上一轮选定的存储实现不因上游新重构反复改判**。fork 的 SQLite 沿用 frame/traces 设计，本轮只把上游 rc.3 的 `parentSource.continuation`／`checkForkSource` 合入并让测试跟随；上游 rows/derived-table 的测试文件维持删除。
3. **上游删除兼容快照字段时，fork 插件改读新发布面而不是恢复兼容层**。`ChatSnapshot.legacy` 删除后，`StatsPills` 与 ui-polish `StatsFloat` 改从 `nodes`/`order` 和 `finalNode` 取数，fork 的子智能体汇总逻辑重接到新 props。
4. **快照 sidecar 有唯一内容门禁，规范源要按既有消费者选择**。多个 headless 场景提示词相同时只保留一个本地 sidecar，其余用 `systemPromptSource`／`toolSchemasSource` 指向它；被 `rescope-vendor` 固定读取的路径要选为规范源，否则先报 ENOENT。authored 场景的 prompt 差异只能靠本地 sidecar，不能靠刷新自动收敛。
5. **上游新增的目录/产品门禁会把 fork 自研包算成缺口，按门禁语义补数据而不是登记豁免**。本轮的 README 双向链接、四个自研分组、实验包登记与包版本对齐都是数据修补；只有真正的产品例外才登记。移动包后的 `lib/` 残留要先 `pnpm run clean`，否则 Web 模块表重复工厂会让整套浏览器测试在秒级失败。

本轮细节见 [合并上游（2026-12-16）](../queries/upstream-merge-2026-12-16.md)。
