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

## 已知问题

- `session-persistence-sqlite` 保留 fork 的 v5 实现，未采纳上游的 frame 缓冲与冷存储重构，v5 需后续移植。
- 全量单元测试并发下有 2 项计时敏感用例（`a2a` 推送重试、`ui-paper-reader` 页面状态）偶发超时，单独运行通过。
- Linux 桌面包在 CI 上已能自行构建（Kit 0.2.4 提供 glibc 引擎），rc.4 记录的本机打包上传不再必需。

## 复发预防

- **合并上游后先跑 `release:verify`**：它会一次列出所有版本落后的成员，比逐个看 `package.json` 快；fork 自研包不会随上游版本自动前进。
- **发布提交要在 `master` 上打标签**：`release:dsh` 在哪个分支运行就在哪个分支提交；本轮在 `master` 上 bump，随后把 `develop` 快进到同一提交，避免两个分支的版本号再次分叉。
- **升级指南与发布同批提交**：`verify-upgrade-guides` 要求 `v<版本>/<条目>/{guide.md,guide.zh.md,guide.i18n.yaml}` 三件套，配对记录用 `verify-translation-pairing --write` 生成。

## 涉及模块

- 发布流程：[发布 dsh 0.2.2-rc.4](release-dsh-0.2.2-rc.4.md)、[发布 dsh 0.2.1-rc.3](release-dsh-0.2.1-rc.3.md)
- 本轮合并：[合并上游 upstream/master（2026-11-29）](upstream-merge-2026-11-29.md)
- 脚本：`scripts/release/{bump,verify,pack}.ts`、`scripts/build.ts`
