---
title: 客户端两门禁：依赖样式表的解析口径与消费者类型负控制夹具
type: query
tags: [gates, client, stylesheet, exports, excalidraw, typescript, fixtures]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 客户端两门禁：依赖样式表的解析口径与消费者类型负控制夹具

## 问题

合并 0.2.3-alpha.3 之后 `pnpm run verify-client-packages` 与 `pnpm run verify-client-package-consumer-types` 双双变红，且两者都属「门禁自身与真实布局脱节」，不是产品代码坏掉：

- `verify-client-packages`：`packages/client/ui-polish/src/client/ExcalidrawPanel.tsx imports stylesheet "@excalidraw/excalidraw/dist/prod/index.css", which does not resolve from packages/client/ui-polish`，底层是 `ERR_PACKAGE_PATH_NOT_EXPORTED`。
- `verify-client-package-consumer-types`：两条混合拼写负控制在 NodeNext 与 Bundler 下都「意外编译通过」，门禁因此判定夹具不再能区分「发布布局」与「根再导出 `./client` 的布局」。

## 根因一：依赖样式表有两套解析口径

- 依赖其实早就声明了：`@excalidraw/excalidraw` 在 `packages/client/ui-polish/package.json` 的 `devDependencies` 里（`^0.18.1`），分区没问题，所以「提升成直接依赖」不是根因。
- 该包 `exports` 是 `"."`（development/production/default 三个条件）、`"./index.css"`（只有 `development` 与 `production` 两个条件、**没有 default**）、`"./*"`（只有 types）。Node 的 `require.resolve` 只认 node/require/module-sync/default，对 `dist/prod/index.css` 与声明的 `index.css` 一样的结论：`ERR_PACKAGE_PATH_NOT_EXPORTED`。
- 客户端构建侧本来就有绕法：`packages/client/tsdown.client.ts` 先 `require.resolve`，失败再按包名解析到含 `package.json` 的包根、把子路径拼上去（物理路径回退）。所以 `build:artifacts` 的 client 门一直是绿的，`lib/assets/vendor/@excalidraw/excalidraw/dist/prod/fonts/*` 也照常发布。
- 门禁侧却只走 `createRequire(...).resolve()`。同一个 import，构建能编译、门禁读不到，就成了两套口径。
- 改成声明的子路径 `@excalidraw/excalidraw/index.css` 救不了：构建的物理回退会拼出 `<包根>/index.css`（文件不存在），反而把 client 构建搞红。`vitest.config.ts` 另有一条同一原因的 specifier 别名（`excalidrawCssAlias`），说明这条 exports 缺口在本机已有三处知识。

## 根因二：夹具的 package-root 拼写被整批改掉

- 上游在 0.2.3-alpha.3 加的 `scripts/fixtures/client-package-consumer/` 用 package-root 与 `/client` 两种拼写做正控制，并以「根 `types` 是指向 `./client` 的独立转发文件」的副本做负控制。
- fork 合并 0.2.3-alpha.3 时把四个夹具里的 package-root 拼写整批换成了 `/client`（`root-spelling.ts`、`root-augmentation.ts`、`mixed-spellings.ts`、`two-file-assertions.ts`，7 行）。于是两个正控制与负控制编译的是同一份 `/client` 声明，负控制必然通过。
- 门禁脚本本身与上游逐字一致，`ui-slots` 的 `exports` 也没被 fork 改动（根与 `./client` 仍指向同一个 `lib/types/client/index.d.ts`），所以恢复上游原文即可，不需要改门禁或包布局。

## 修法

- 新增 `packages/client/css-asset-resolution.ts`：`DependencyStylesheet` 带 package / subpath，`resolveDependencyStylesheet(source, importer)` 先按 exports 解析、失败再按包根 + 子路径取物理文件。`tsdown.client.ts` 与 `scripts/verify-client-packages.ts` 共用这一份实现，不留第二份拷贝（`duplication` 当时为 0 块）。
- 门禁保留「先 exports、失败回退」的顺序与两条失败信息：完全解析不到时报「does not resolve from <包目录>」；物理文件缺失时报出包名、子路径、解析基准与该路径本身。
- 消费者类型门禁只恢复四个夹具的上游原文，不删负控制断言、不加豁免。
- 没有改客户端 import、依赖分区或锁文件；`pnpm patch` 给第三方 exports 补 default 的方案被否：本机离线重装风险高，且是长期第三方维护面。
- 新文件落在 `packages/client/` 顶层（不是任何包的 `src/`），因此两侧程序面都要登记：`tsconfig.client.json` 的 include（构建预设导入它）与 `tsconfig.host.json` 的 include（门禁脚本导入它）。

## 验证

- `pnpm run verify-client-packages`：84 个客户端包通过（82 动态 / 2 静态链接、6 个 package-asset 导出、1379 处 `/client` 引用）。
- `pnpm run verify-client-package-consumer-types`：5 个消费者程序在 NodeNext 与 Bundler 下编译通过，2 个混合拼写程序在有转发根的副本上失败。
- `pnpm run build:artifacts` 8/8、`pnpm run typecheck` 5/5、`pnpm run lint` 退出 0、`pnpm run duplication` 0 块、`pnpm exec vitest run packages/client/ui-polish/tests` 36 文件 / 792 用例通过。
- 反证两例：把导入临时改成 `@excalidraw/excalidraw/dist/prod/missing.css`，门禁报「package @excalidraw/excalidraw subpath "dist/prod/missing.css" resolves from packages/client/ui-polish to …，which does not exist」；改成不存在的包名 `@excalidraw/absent-package/styles.css`，门禁报「does not resolve from packages/client/ui-polish」。两次临时改动都已还原。
- 门禁的回归用例进了 `scripts/verify-client-packages.spec.ts`：一条覆盖「exports 只在 development/production 下声明样式表」的读取，一条覆盖物理文件缺失的报错；两个用例原先各自复制了临时夹具写入循环（`duplication` 因此冒出 1 块），抽成 `writeFiles` 后回 0。
- `pnpm run constraints` 仍未绿，两项与本次改动无关：`packages/privacy/no-telemetry` 的 repository 指向 fork 自家仓库、`packages/session/session-persistence-sqlite` 的 `files` 缺 `lib/worker.cjs` 与 `resources/sql/**/*.sql`。用 `git stash -u` 在未改动的 HEAD 上复跑得到同样两条，属既有 fork 债务。

## 复发预防

- 给 Client 源码加第三方样式表导入时先看对方的 `exports`：只有 `development`/`production` 条件的包，不能指望 Node 解析，也不能改用它的声明子路径（构建的物理回退会拼出不存在的文件）；构建与门禁必须共用同一份解析实现。
- 合并上游后跑 `verify-client-package-consumer-types`：**负控制通过**就是夹具失效的信号（正控制绿不能当证据）。恢复夹具时对照上游原文，不要顺手把 package-root 拼写改成 `/client`。
- 新增 `packages/client/` 顶层的共享文件要同时登记 `tsconfig.client.json` 与 `tsconfig.host.json` 的程序面，否则 composite 报 TS6307。
