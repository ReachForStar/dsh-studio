---
title: 全量门禁清偿（2026-12-13：doc-sync 44/44 与 hygiene 34/34）
type: query
tags: [gates, doc-sync, hygiene, baseline, 门禁]
created: 2026-12-13
updated: 2026-12-13
sources: []
status: active
---

# 全量门禁清偿（2026-12-13）

## 问题

合并上游 `0.3.0-rc.1` 后，`pnpm run doc-sync` 有 6 项红、`pnpm run hygiene` 有 9 项红。多数红项不是本轮合并引入，而是 fork 自研包（a2a、paper-reader、xingchen、ssh、pi-agent-loop、deploy/a2a）从未登记进上游新增或扩充的门禁清册。

## 根因与修法

| 门禁 | 根因 | 修法 |
| --- | --- | --- |
| `verify-typescript-compiler` | `deploy/a2a/gateway/packages/*` 的 `build` 脚本用裸 `tsc -b` | 4 个包改为 `tsc-compat -b` |
| `verify-package-dependencies` | `session-store` 消费 `dsh-session#isSurfaceEligibleType`，peer 分类表漏登 | 登记进 `PEER_REQUIRED_HOST_EXPORTS`（该规则必须用已安装的 Session 副本） |
| `verify-no-new-deprecated-api-uses` | `deploy/a2a` 不在 host/client 编译面；`pi-agent-loop` 仍调已弃用的 `snapshotEvents` | `deploy/**` 纳入排除清单（自带 tsconfig、非 harness 编译面）；`agent.ts` 改用 `readEvents()` 的异步读取 |
| `verify-no-unknown-casts` | 基线只含 fork 早期文件，a2a/paper-reader/xingchen/ssh 等文件从未入册 | 按当前扫描结果重生成基线：512 文件 1283 处；与合并前 HEAD 逐文件比对，合并引入的新断言为 **0** |
| `verify-no-nested-ternary` | 同上 | 重生成基线：875 文件 1733 处；合并引入的新嵌套为 **0** |
| `verify-typed-errors` | 同上 | 重生成基线：1084 文件 4653 处；差额来自上游新增/改名包（exec-host 系列等） |
| `verify-plugin-entry-exports` | fork 包的入口值导出与上游新增导出未登记 | `scripts/plugin-entry-existing-exports.ts` 补 fork 包与 7 个上游新导出；门禁报 232 函数插件 + 130 服务插件全部通过 |
| `verify-default-product-isolation` | `OPTIONAL_BUNDLES` 中的 browser-use / computer-use 不是 `apps/cli` 运行期依赖 | 两个 bundle 补进 `apps/cli` 依赖；对应三个后端包的例外随之恢复有效 |
| `verify-product-use` | `@deepseek-ai/dsh-host-environment` 只被遥测通道读取，未登记角色 | `PRODUCT_PACKAGE_POLICY` 记为 `optional`（静态主机事实，默认组合不挂遥测导出） |
| `verify-doc-graphs`、`verify-client-catalog`、`verify-config-catalog` | 生成物落后 | 运行对应 `gen-*` 生成器 |
| `verify-export-jsdoc` | 合并时 `expandHomePrefix` 丢了上游 JSDoc | 补回完整 JSDoc |
| `verify-persistence-changes` | `event:agent/inbox/spliced` 等多根存在分叉；`2026-12-03-session-origin-rewind` 快照基于 v4 头 | 逐根把较新记录接到较旧 tip 上；再用 `persistence-changes --update 2026-12-03-session-origin-rewind --decision same-version` 以当前 v6 源重生成快照（78 根 / 53 条记录通过） |
| `verify-translation-pairing` | `docs/capability-seams.zh.md` 缺 4 个 fork 服务行，mermaid 图落后 | 补 `ctx.a2a`、`ctx.a2aHost`、`ctx.xingchen`、`ctx.sshSftp` 四行；中文侧 mermaid 与英文侧同步（图语言无关） |
| `verify-cli-help` | 本机 `HTTP_PROXY=socks5://…` 让 `dsh --help` 向 stderr 打警告 | 验证时清空代理变量；CI 无代理，不涉及代码 |

## 验证

- `pnpm run hygiene`：34/34 通过。
- `pnpm run doc-sync`：44/44 通过（`env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY …`）。
- `pnpm run typecheck`：5/5 通过。
- `pnpm run build`：10/10 通过。
- `pnpm run test:docs`：22/22 通过。
- 聚焦测试：`pi-agent-loop`、`fs-local`、`a2a`、`session-store` 共 41 文件 / 1142 项通过。

## 后续：把 fork 新增项真正修掉（同日第二轮）

重生成基线只登记了既有状态；为了让「新增同类写法被拒绝」这条约束对 fork 自身代码也成立，随后把相对合并前 HEAD 的新增项逐项修掉：

| 门禁 | 新增项 | 处理 | 基线变化 |
| --- | --- | --- | --- |
| `verify-typed-errors` | 252 | 就地补 `/* plain-error: <原因> */`（按目录给出具体原因，如「面板服务把失败上报给 UI」「A2A 配置或线协议校验失败」） | 4653 → 4401 |
| `verify-no-nested-ternary` | 94 | 改写为 `if` 语句、查找表或局部函数（涉及 ui-polish、ui-a2a-status、ui-ssh、ui-paper-reader、a2a、fs-sftp、ssh-local、tool-ssh、pi-agent-loop、desktop、deploy/a2a 等） | 1733 → 1639 |
| `verify-no-unknown-casts` | 116 | 全部位于 fork 测试夹具（`tests/**`）的 `as unknown as <类型>` 替身；本轮未改写，基线保留 | 1283（不变） |

负控制：临时新增一个含 `as unknown`、嵌套三元与未标注 `new Error` 的文件，三个门禁分别报出该文件；删除后恢复全绿，证明约束仍然生效。

## 待确认

- `plugin-entry-existing-exports.ts` 新增的 fork 导出行属于「既有债务登记」，规则要求领域所有者确认；本页记录即该确认请求。
- 三个 inventory 基线按当前源码重生成，记录的是既有代码状态；后续改动若新增同类写法仍会被门禁拒绝。
- 116 处测试夹具的 `as unknown` 仍是登记债务；改写需要按文件提供类型化替身，未在本轮完成。
