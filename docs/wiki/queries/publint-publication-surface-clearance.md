---
title: publint 发布面清偿：exports 子路径与 files 对齐（2026-12-02）
type: query
tags: [门禁, publint, 发布面, 包元数据, fork]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# publint 发布面清偿：exports 子路径与 files 对齐（2026-12-02）

## 问题

`pnpm run publint` 退出码 1，439 个包里 18 个报项，看起来是两类：14 个包的 `pkg.exports["./src/*"] is ./src/* but does not match any files`、`claude-code-mods` 的 `./examples/*` 同类报项，以及 `api/gateway`、`client/connection`、`typert/registry` 缺 `engines.node`／`sideEffects`。

按 `scripts/publint-all.ts` 与 publint 0.3.24 的源码核对后，这 18 条只有**一条**能让退出码为 1：`packages/fs/tool-excalidraw` 的入口 import 了未发布的 tsdown 共享 chunk（`lib/errors-yvdU78x-.js`、`lib/render-B-XluG7t.js`），属于门禁自算的 `publicationClosureViolations`。其余全是 warning／suggestion，但它们指向真实的发布面缺陷，本轮一并清偿。

## 门禁怎么判定

- 发布面由 `publicationFiles()` 组装：`package.json` 加 manifest `files` 逐条 `globSync` 命中的路径，再加 `README*`／`LICENSE*`／`LICENCE*`／`CHANGELOG*`／`CHANGES*`／`HISTORY*`／`NOTICE*`。目录条目用 `readdirSync` 递归展开（`**/*` 会跳过点号开头的路径段，而 npm 会发布被包含目录里的点文件），所以 `"src"`、`"lib/assets"` 这类目录条目本身就能让整棵树进入发布面。
- 失败条件是 `message.type === 'error'` 或 `publicationClosureViolations` 非空；warning 与 suggestion 只打印不失败。
- 实测分级：`EXPORTS_GLOB_NO_MATCHED_FILES`（`./src/*` 那条）= warning，`USE_ENGINES_NODE`／`USE_SIDE_EFFECTS` = suggestion，`NESTED_PACKAGE_JSON_FIELD_IGNORED`（`agent-preset` 的 `skills/` 模板里的嵌套 `package.json` 带 `exports`）= warning。
- 相对 import 的闭包检查由门禁自己做：发布面里每个 `.js`/`.mjs`/`.cjs` 的相对 import 必须在发布面里解析到文件，唯一的例外是 Client 入口文件承载的同目录 chunk。

## 逐包处理

| 包 | 报项 | 做法 |
| --- | --- | --- |
| `a2a/a2a`、`a2a/a2a-host`、`a2a/tool-a2a`、`client/ui-a2a-status`、`client/ui-paper-reader`、`client/ui-polish`、`client/ui-ssh`、`remote/fs-sftp`、`remote/ssh`、`remote/ssh-local`、`remote/subprocess-sftp`、`remote/tool-ssh`、`subagent/subagent-pi` | `./src/*` 悬空 | `files` 末尾补 `"src"` |
| `fs/tool-excalidraw` | `./src/*` 悬空 + 入口引用未发布 chunk（唯一 error） | `files` 的 `"lib/index.js"` 改为 `"lib/*.js"`，并补 `"src"` |
| `experimental/claude-code-mods` | `./examples/*` 悬空 | `files` 在 `"lib/index.js"` 后补 `"examples"`，并在 `packageFileExtras` 登记同一条目 |
| `api/gateway`、`client/connection`、`typert/registry` | 缺 `engines.node` | 补 `"engines": { "node": "^24.22.3 || >=26.13.1" }`，与根 `package.json`、`apps/cli` 一致 |

两个取舍的判据：

- **补 `files` 而不是删 `./src/*` 导出。** 同 scope 的 `@reachforstar/dsh-a2a-status`、`dsh-host-ssh-remotes`、`dsh-no-telemetry`、`dsh-xingchen` 早就发布 `src` 并通过本门；上游 `@deepseek-ai/dsh-` 发布面的规范（`expectedDshPackageFiles` 末位 `'src'`，配 `lib/types/**/*.d.ts.map` 与 `lib/**/*.js.map` 让编辑器打开声明背后的实现）同样以发布源码为前提。仓库内没有任何 `<包名>/src/*` 消费方，删导出也能过门，但会把已声明的能力收窄，改动面更大。
- **`tool-excalidraw` 用 `lib/*.js` 而不是逐个列 chunk 家族。** tsdown 把 `src/errors.ts`、`src/render.ts` 拆成带哈希的共享 chunk，家族名会随源改动重新分配；只写 `lib/index.js` 会漏掉 chunk，`apps/cli` 已有 `lib/*.js` 的同类写法。
- **`engines.node` 只补在这三个包。** publint 的 `USE_ENGINES_NODE` 只在包向 Node 发布入口（`exports` 带 `node`／`require` 条件，或 CJS `main`）时提示；全仓库只有这三个包的 `./client` 带 `node` 条件，所以这是定位准确的补字段，不是给 439 个包统一加元数据。

## 未改项与理由

| 报项 | 为什么不改 |
| --- | --- |
| `api/gateway`、`client/connection`、`typert/registry` 的 `sideEffects` | 三个包都发布 `./client` 浏览器 bundle，`lib/client.browser.js` 顶层就是 `window.__ModuleLoader__.load({...})` 注册调用，被 import 的目的正是这条注册副作用，写 `"sideEffects": false` 会让打包器把它摇掉。全仓库只有纯函数的 `packages/util/time` 声明了 `sideEffects: false`，这条属于上游既有 suggestion，保持不改。 |
| `preset/agent-preset` 的两条 `NESTED_PACKAGE_JSON_FIELD_IGNORED` | 报的是随包发布的 `skills/` 下两个模板（`templates/mcp/package.json`、`templates/decoration/package.json`）。它们是被用户安装到别处的插件包模板，`exports` 在模板自己的根 `package.json` 上有效；删掉只会让模板失去应有的入口。属 warning，不影响退出码。 |

## 验证

- `pnpm run publint`：exit 0。输出剩 3 条 `sideEffects` suggestion 与 2 条 `NESTED_PACKAGE_JSON_FIELD_IGNORED` warning，见上一节。
- `pnpm run constraints`：仅剩 2 条既有红项（`privacy/no-telemetry` 的 `repository` 写法、`session/session-persistence-sqlite` 的 `files` 期望）。在本次改动前的 HEAD 上复跑同一条命令得到同一集合，没有新增。
- `pnpm run verify-package-dependencies`：exit 0（114 包匹配发布依赖策略）。
- `pnpm run build:artifacts`、`pnpm run typecheck`、`pnpm run lint`：exit 0；`pnpm run duplication`：0 块。

## 踩坑与复发预防

- **本 worktree 直接跑 `publint` 会全红。** 门禁读的是 `files` 里声明的 `lib/` 产物，未构建时每个包都报 `lib/index.js`、`lib/types/index.d.ts` 不存在（439 包 × 4 条），看起来像发布面回归。先 `pnpm run build:artifacts` 再跑本门。
- **新增或改动 `exports` 子路径必须同时确认发布面。** `@deepseek-ai/dsh-` 包的发布面由 `expectedDshPackageFiles` 推导，`lib/*.js`、`lib/client.*.js`、`lib/assets` 这类由导出条件自动推导；不属于自动项的独立条目（如 `examples`、`skills`、额外的 chunk 家族）要写进 `scripts/check-workspace-constraints.ts` 的 `packageFileExtras`，否则 `constraints` 会报 `files` 期望不符。
- **fork 包（`@reachforstar/`）的 `files` 不受 `constraints` 检查**，`publint` 是唯一看它们的门禁，改动这些包的发布面只能靠本门判红。
- **有共享 chunk 的包不要只发布入口文件。** 入口 import 的哈希 chunk 漏发布会让包在消费者机器上运行即失败，本门的闭包检查能抓住这种情形。
