---
title: 发布 dsh 0.2.3-alpha.3（合并上游 alpha.3 后的首个 fork 版本）
type: query
tags: [release, 发布, 版本对齐, 升级指南, 已知问题]
created: 2026-11-30
updated: 2026-11-30
sources: []
status: active
---

# 发布 dsh 0.2.3-alpha.3（合并上游 alpha.3 后的首个 fork 版本）

## 问题

fork 把上游 `dsh-v0.2.3-alpha.3` 整体合入后，需要对外发布一个版本。上游已经把同名版本推到 npm，而 fork 自研的 20 个包仍停在 `0.2.3-alpha.2`。

## 根因

- **版本号不一致**：合并只带入了上游成员的版本号，`packages/a2a/*`、`remote/ssh*`、`xingchen`、`ui-polish`、`ui-paper-reader`、`pi-agent-loop`、`session-persistence-sqlite` 等 20 个 fork 成员没有跟随，`release:verify` 直接报「members must share one version」。
- **npm 同号占用**：`@deepseek-ai/dsh*@0.2.3-alpha.3` 已在上游发布。桌面运行时按「包名 + 版本」解析依赖，未覆盖的包会从公共 registry 取到上游那份，与本地 tarball 混装（详见 [发布 0.2.2-rc.4](release-dsh-0.2.2-rc.4.md)）。

## 解法

1. `pnpm run release:dsh 0.2.3-alpha.3`：把家族 439 个成员统一写为 `0.2.3-alpha.3`，脚本自行提交。
2. `pnpm run release:verify --family dsh`：439 个成员版本统一、发布顺序可解析（3 条 peer 声明不参与排序）。
3. `pnpm run build:official`：official 剖面构建，构建记录绑定发布提交。
4. `pnpm run release:pack --family dsh --out dist/npm`：439 个 tarball + `publish-order.txt`，打包后压成 `dsh-0.2.3-alpha.3-npm.tar.gz.zip`。
5. 补升级指南 `docs/upgrade-guide/v0.2.3-alpha.3/client-entry-subpaths/`（客户端入口 `/client`、工具包改名、`ToolsService.getAll`、`writeBytes(data)` 四条对外变更）。
6. `master` 与 `develop` 推到同一提交，打标签 `dsh-v0.2.3-alpha.3`，`gh release create --latest` 附上 zip。

## 发布结果

已发布 `dsh-v0.2.3-alpha.3`（仓库 Latest，标记为定制版），资产 `dsh-0.2.3-alpha.3-npm.tar.gz.zip`（约 64 MiB，439 个 tarball 与发布顺序表）。发布同时触发两条 `Release Desktop` 工作流（`push` 与 `release` 各一次，属既有设计）。

发布说明写明了版本号与 npm 上游同号的后果：本页资产是唯一与本次代码一致的产物。

## 发布后的 CI 失败与修复

`Release Desktop` 的 macOS x64 作业在打包冒烟阶段失败：`desktop runtime: xlsx Office operations failed: OfficeKitError: LibreOffice conversion timed out`。

- **根因**：上游合并把 LibreOffice Kit 升级到 0.2.4，该版本不再提供 WASM 兜底，只装目标平台的原生引擎。x64 macOS runner 冷启动时 LibreOffice 要建配置目录并扫描字体，耗时超过 kit 的默认 `timeoutMs`（60 秒）；arm64 与 Windows 目标在同一提交通过。
- **修复**：`packages/bundle/web-app/cordis.patch.yml` 的 `office-kit` 行把 `timeoutMs` 设为 `180000`。该值是「结束挂死转换」的期限而不是性能目标，放宽后冷启动有足够余量。
- **重建路径**：`Release Desktop` 的 `workflow_dispatch` 不指定 `ref`，检出的正是默认分支，因此先提交修复到 `master`，再 `gh workflow run release-desktop.yml --ref master -f release_tag=dsh-v0.2.3-alpha.3`，四个目标全部成功，mac-x64 的 dmg 与 `SHA256SUMS-mac-x64` 补进 release。
- **重跑无效的情形**：对同一 tag 的 run 做 `gh run rerun --failed` 仍会检出同一个 tag 提交，修复不在其中，因此必须走 `workflow_dispatch`。

## 桌面版 Cua Driver 的两个报错（2026-11-30）

安装后启用 Cua 相关能力时报两行错：

1. **`library open failed: … app.asar/dsh/node_modules/@trycua/cua-driver-linux-x64-gnu/libcua_driver_sdk.so: Not a directory`**：`@ubjs/node` 的 `resolveLibPath` 用 `require.resolve('<平台包>/package.json')` 取库路径，Electron 的解析结果始终是 `app.asar` 内路径；Rust 侧把该字符串直接交给系统 `dlopen`，而归档内的路径不能打开。只把包放进 `asarUnpack` 不够——文件在 `app.asar.unpacked`，解析仍指回 `app.asar`。
2. **`service "computerUse" has been registered`**：`@deepseek-ai/dsh-cua-bundle` 与 `@deepseek-ai/dsh-computer-use` 两个可选包各自 insert 一行 `@deepseek-ai/dsh-computer-use`，同时启用就挂两次同一个服务。修法是把两边的行 id 对齐成同一个 `computer-use`，按 id 合并成一行。

已合入的修法：`asarUnpack` 增加 `**/node_modules/@trycua/**/*`；行 id 对齐；新增 `apps/desktop/scripts/unpacked-library-paths.mjs` 在 `prepare:dsh` 里把解析结果改写成 `app.asar.unpacked` 下的真实路径，并为它补 4 项单测。

**定位结论**：第一次重建后安装包里的 `node-runtime.js` 仍是原样，加上「装了就一定改写、否则抛错」的断言后本地跑 `prepare:dsh` 才发现——**库解析点不止一个**。`@trycua/cua-driver` 的 `dist/native/` 下有三个模块各自调用 `resolveLibPath`（`node-runtime.js` 的 `sdkLibrary`、`cua_driver_sdk-ffi.js` 与 `cua_driver_contract-ffi.js` 的 `libPath`），只改第一个仍然会从归档里 `dlopen`。现在改写会遍历整个包（含 pnpm store 里的副本），逐个解析点都加 `unpackedLibraryPath` 包装，并在一个解析点都没找到时让打包失败。

本机验证分两步：先把三个模块改写后覆盖进已安装的 `app.asar.unpacked`，`require('@trycua/cua-driver')` 从 `library open failed` 变为正常导出；再用 CI 重新构建的安装包（`sha256 e9a7b851…`）重装，deb 里三个模块都带 `unpackedLibraryPath`，装好后同一命令导出 151 项。

同时核对打包后的组合：`dsh-cua-bundle/cordis.patch.yml` 与 `dsh-computer-use/cordis.patch.yml` 的注册表行 id 都是 `computer-use`，两个可选包同时启用只挂一行，`service "computerUse" has been registered` 不再出现。

## 已知问题

- `session-persistence-sqlite` 保留 fork 的 v5 实现，未采纳上游的 frame 缓冲与冷存储重构，v5 需后续移植。
- 全量单元测试并发下有 2 项计时敏感用例（`a2a` 推送重试、`ui-paper-reader` 页面状态）偶发超时，单独运行通过。
- Linux 桌面包在 CI 上已能自行构建（Kit 0.2.4 提供 glibc 引擎），rc.4 记录的本机打包上传不再必需。

## 本机升级安装（2026-11-30）

从 `0.2.2~rc.4` 升到 `0.2.3~alpha.3` 的三处本机前提：

1. **资产下载要走镜像**：`gh release download` 直连 `release-assets.githubusercontent.com` 会 `i/o timeout`，走代理也只跑到 8 MiB 就 `unexpected EOF`；改 `https://gh-proxy.com/https://github.com/…/releases/download/<tag>/<file>` 后约 1.7 MB/s 拉完 352 MiB。
2. **提权用 `pkexec`**：本机 `sudo -n` 需要密码，`pkexec dpkg -i <deb>` 走桌面 polkit 弹窗授权；`pkexec true` 在无桌面会话时返回 `Request dismissed`，有会话时正常放行。
3. **校验与验收**：先用 release 里的 `SHA256SUMS-linux-x64` 核对 deb，装完用 `dpkg -s deepseek-harness` 看 `0.2.3~alpha.3`（dpkg 会把 `-` 归一成 `~`），再确认 `@deepseek-ai/libreoffice-kit` 为 0.2.4 且 `libreoffice-kit-linux-x64-glibc` 引擎在位、`ELECTRON_RUN_AS_NODE=1 <binary> -e "…"` 能打印 Electron 版本。

直接运行 `deepseek-harness` 会拉起 GUI，并打印 `desktop update: unsupported feed platform linux`——未签名 Linux 构建本来就没有更新源，不是故障。

## 复发预防

- **合并上游后先跑 `release:verify`**：它会一次列出所有版本落后的成员，比逐个看 `package.json` 快；fork 自研包不会随上游版本自动前进。
- **发布提交要在 `master` 上打标签**：`release:dsh` 在哪个分支运行就在哪个分支提交；本轮在 `master` 上 bump，随后把 `develop` 快进到同一提交，避免两个分支的版本号再次分叉。
- **升级指南与发布同批提交**：`verify-upgrade-guides` 要求 `v<版本>/<条目>/{guide.md,guide.zh.md,guide.i18n.yaml}` 三件套，配对记录用 `verify-translation-pairing --write` 生成。

## 涉及模块

- 发布流程：[发布 dsh 0.2.2-rc.4](release-dsh-0.2.2-rc.4.md)、[发布 dsh 0.2.1-rc.3](release-dsh-0.2.1-rc.3.md)
- 本轮合并：[合并上游 upstream/master（2026-11-29）](upstream-merge-2026-11-29.md)
- 脚本：`scripts/release/{bump,verify,pack}.ts`、`scripts/build.ts`
