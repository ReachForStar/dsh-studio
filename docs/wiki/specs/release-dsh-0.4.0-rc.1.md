---
title: 发布 dsh 0.4.0-rc.1（定制版）
type: spec
tags: [release, 发布, 0.4.0-rc.1, 桌面安装包]
created: 2026-12-29
updated: 2026-12-29
sources: []
status: active
---

## 问题陈述

合并上游 `0.4.0-rc.1` 后，本仓库 `master` 与 `develop` 已包含 0.4.0 系列代码，468 个发布家族成员版本统一为 `0.4.0-rc.1`。需要把该版本作为新的 GitHub Release 发布到 `ReachForStar/dsh-studio`，提供完整、准确的 release note 与 npm tarball 集合，并让 `Release Desktop` 工作流为发布附上四平台桌面安装包。

## 验收标准

- 成功例：`master` 与 `develop` 指向同一发布提交并已推送；本地与 `me` 远端的 `dsh-v0.4.0-rc.1` 标签指向该发布提交（不再指向上游合并提交）；`gh release view dsh-v0.4.0-rc.1` 显示已发布、`isDraft=false`、`isLatest=true`，标题为 `dsh 0.4.0-rc.1（定制版）`。
- 成功例：release note 覆盖上游 0.4.0-rc.1 的用户可见变更、破坏性变更/迁移提示、fork 定制能力与相对上一版发布的差异、已知问题与验证结论，并说明与上游同版本号的 npm 混装风险。
- 成功例：release 资产包含 `dsh-0.4.0-rc.1-npm.tar.gz.zip`，内含 468 个 tarball 与 `publish-order.txt`，文件名均为 `0.4.0-rc.1`；`release:verify --family dsh`、`build:official`、`release:pack` 通过。
- 成功例：`Release Desktop` 工作流由发布事件触发并为四个目标（linux-x64、win-x64、mac-arm64、mac-x64）附上安装包与 `SHA256SUMS-*`；出现失败时按 `workflow_dispatch` 带 `release_tag` 重跑。
- 失败例：标签指向 `a27af8b272` 上游提交、发布为草稿或 prerelease、npm zip 含旧版本 tarball、`master` 与 `develop` 不一致、release note 缺少版本号/资产/验证说明、桌面工作流未触发，均算未完成。

## 设计决策

- 当前 `package.json` 与 468 个家族成员已是 `0.4.0-rc.1`，沿用该版本直接发布，不执行 `release:dsh` 重写；构建绑定发布提交的官方客户端环境。
- GitHub Release 使用非 prerelease 的 `--latest`：桌面安装包的内置更新源读取 `releases/latest/download`，prerelease 无法作为 Latest 提供更新元数据，沿用 0.2.2-rc.4 以后的既有做法。
- 同名 tag 处理沿用上一轮发布：上游已有 `dsh-v0.4.0-rc.1` 标签指向上游提交，本地用 `git tag -f` 移回 fork 发布提交，远端由 `gh release create` 在 `master` HEAD 新建，不使用强推。
- 版本号与上游 npm 已发布的 `0.4.0-rc.1` 相同，存在同号混装风险；按用户指定版本发布，同时在 release note 明确说明本页 zip 才是与本次代码一致的 tarball 集合，不另改版本号。

## 验证方式

- 流程验证：`pnpm run release:verify --family dsh`、`pnpm run build:official`、`pnpm exec tsx scripts/release/pack.ts --family dsh --out dist/npm`、zip 内容与文件名校验。
- 发布验证：`gh release view dsh-v0.4.0-rc.1 --json ...` 核对标签、状态、Latest、标题、正文与资产；`git ls-remote me refs/heads/master refs/heads/develop refs/tags/dsh-v0.4.0-rc.1` 与本地一致。
- 桌面验证：`gh run list --workflow release-desktop.yml` 核对触发与结论，`gh release view --json assets` 核对四平台安装包和校验和。
- wiki 验证：新增/更新 `queries/release-dsh-0.4.0-rc.1.md`、`index.md`、`log.md`，相对链接有效，`qmd update` 后可检索。

## 关联

- 合并来源：[upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md)
- 上一版发布：[release-dsh-0.2.3-alpha.4.md](../queries/release-dsh-0.2.3-alpha.4.md)
- 发布流程：[release-dsh-0.2.1-rc.3.md](../queries/release-dsh-0.2.1-rc.3.md)、[release-dsh-0.2.2-rc.4.md](../queries/release-dsh-0.2.2-rc.4.md)
- 记录：[release-dsh-0.4.0-rc.1.md](../queries/release-dsh-0.4.0-rc.1.md)
