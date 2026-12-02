vbc gcc---
title: 第 6 代会话格式发布与 hygiene 全清偿（2026-12-02）
type: query
tags: [session, 格式代际, 迁移, sqlite, hygiene, 门禁, 发布]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 第 6 代会话格式发布与 hygiene 全清偿（2026-12-02）

## 问题

`verify-persistence-changes` 长期阻断 `doc-sync`：持久化历史有三处分叉，且约 44 处类型更改没有任何确认记录，其中 28 处带 `requiresCompatibilityReview`。同期 `hygiene` 有 10 门红项（publint、constraints、`verify-product-use`、`verify-client-packages`、`verify-locale-metadata`、`verify-no-unknown-casts`、`verify-empty-catch`、`verify-plugin-entry-exports`、vendor rescope、客户端消费者类型）。

## 分叉怎么解

按**记录写入当时的真实沿革**重排前驱，而不是按提交日期：

| 根 | 原来 | 改成 |
| --- | --- | --- |
| `JsonlHeaderLine` / `SessionHeader` | `2026-11-20-side-session-origin` 声明前驱为 `initial` / `…-v4` | 让 `2026-10-03-session-format-v5` 承接 `side-session-origin`（该记录写于 v5 升代之前，其快照仍是版本 4） |
| `event:agent/inbox/spliced` 等四个消息根 | `im-message-source` 与 `retain-removed-fork-events` 共用前驱 | 按提交顺序接成 `cua-input-notices → im-message-source → retain-removed-fork-events → plugin-reference-source` |

判据不是提交时间，而是**记录自身的快照**：`side-session-origin` 的 `SessionHeader.version` 是 4，说明它必须排在 v5 升代记录之前；把它排到后面会触发「版本变化必须是 version-bump」。改完只动 `.md` 与 `.zh.md` 的机器块，语义与 `after` 摘要都不变。

## 为什么升代、升代做了什么

当前写入器产出的一部分声明已超出 v5 记录：`origin` 从字面量 `subagent` 放宽到 `subagent | side`，消息来源新增产生方自有种类并放宽既有种类的负载。这些都是**放宽**（没有删除、没有收窄），所以：

- 新边 `packages/session/session-format-v5-to-v6` 是**同一性转换**：逐字复制事件与坐标，只把头部版本字面量改成 6；它仍做两件事——拒绝非可忽略的未知事件类型、拒绝与自身负载不符的投递坐标，并保留 V5 边已有的 `plugin:` 命名空间处理。
- 上报得到 `version-bump` 记录 `docs/persistence-changes/2026-12-02-session-format-v6.md`，覆盖 78 个根。
- V5 完整 schema 与双语格式页归档到 `docs/persistence-changes/historical-formats/v5.*`，来源标签取 `dsh-v0.2.3-alpha.4`（本 fork 最后一个写 v5 的发布）。

### SQLite 存储代际

`SQLITE_SESSION_FORMAT_VERSION` 跟随升到 6，但**不能只改常量**：旧数据库头里是字面量 5，直接比 `SESSION_FORMAT_VERSION` 会把既有用户库判成不支持。做法是编解码器接受 5 与 6 两种字面量、解码后一律按当前代还原，并在**首次写入打开**时用一次事务把 trace 头改写为 6；分段与帧逐字节不变（这一代没有改行）。读取路径在升级前照常可用。

升级指南 `docs/upgrade-guide/v0.2.3-alpha.4/session-format-v6/guide.md` 记录外部可观察面：旧读取器会在头部校验阶段拒绝 v6 文件、JSONL 后继文件名是 `session.v6.jsonl`、SQLite 头改写不可由旧程序回退。

## 连带要改的消费者

- `session-format-catalog/src/generated.ts`：由 `gen-session-format-catalog` 从各包的 `dsh.sessionFormatMigration` 元数据重生成；catalog 包与新边之间要补 workspace 依赖与 tsconfig 引用，否则生成器报「catalog package lacks dependency」。
- 测试里表达「当前写入器」的版本字面量统一换成 `SESSION_FORMAT_VERSION`；表达「某条边的来源/目标代际」的字面量保留（例如 V4→V5 边的 `sourceHeader` 仍是 4、`releasedV5SessionFormatCodec` 的物理头必须是 5）。把两者混用是这轮最主要的返工来源。
- 快照语料的保留代际要加上上一代（`RETAINED_HISTORICAL_VERSIONS`），否则策略门报「selected Session generation v5 must be a retained historical generation」。

## hygiene 各门的修法要点

| 门禁 | 根因 | 修法 |
| --- | --- | --- |
| `verify-plugin-entry-exports` | 插件入口导出了 Loader 不读的值 | 搬进包内 `./internal` 子路径（指向 `lib/types/*.js`），根入口只留 Loader 四件套与错误类；陈旧登记行删除 |
| `publint` | fork 包 `exports["./src/*"]` 悬空、三个带 Node 入口的包缺 `engines.node`、`tool-excalidraw` 只发布入口文件却引用共享 chunk | `files` 补 `src`；`tool-excalidraw` 改 `lib/*.js`；`engines.node` 与根一致；`sideEffects` 是真副作用包，按上游告警保留不改 |
| `verify-client-packages` | 第三方包 `exports` 的 `./index.css` 只有 development/production 条件，门禁只走 `require.resolve` | 把构建侧已有的物理路径回退抽成 `packages/client/css-asset-resolution.ts`，构建与门禁共用；不改产品源码与依赖 |
| `verify-client-package-consumer-types` | 合并上游时把负控制夹具的 package-root 拼写整批改成 `/client`，负控制失去区分力 | 按上游原文恢复夹具，断言不动 |
| `verify-product-use` | 出厂去遥测后 7 个包没有默认挂载点 | 在 `scripts/product-package-policy.ts` 登记 `optional` 并写实际挂载状态 |
| `constraints` / `verify-locale-metadata` | `no-telemetry` 的 repository 与 locale 目录缺失；`session-persistence-sqlite` 的 `files` 少了 worker 与 SQL 资源 | 补齐元数据与产物声明 |
| `rescope-vendor` | 文档残留 rescope 前包名 | 指代依赖包的改名；两份升级指南里的 cordis 是 **agent preset id**，按同族既有做法登记 `GENERIC_SKIPS` 而非改名 |

## 复发预防

- 升代前先跑 `verify-persistence-catalog` 再 `verify-persistence-formats --archive N`；只有该步完成后才动写入器常量，否则归档命令会拒绝。
- 生成物门禁（`gen-session-format-catalog`、`gen-persistence-catalog`、`gen-config-catalog`、`gen-doc-graphs`）在升代与重构后都要重跑，别等 `doc-sync` 报红。
- 新增包的三件套：workspace 依赖、tsconfig `references`、`gen-tsconfig-paths` 生成的 `paths` 别名；缺任一项分别报「catalog package lacks dependency」「TS6307」「does not resolve to workspace source」。
- 门禁的「新红项」判定必须拿改造前基线对照（独立 worktree 跑同一条命令再 diff），不要凭印象。
