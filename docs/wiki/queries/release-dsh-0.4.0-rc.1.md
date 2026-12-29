---
title: 发布 dsh 0.4.0-rc.1（定制版）
type: query
tags: [release, 发布, 0.4.0-rc.1, 桌面安装包]
created: 2026-12-29
updated: 2026-12-29
sources: []
status: active
---

## 问题

合并上游 `0.4.0-rc.1` 并推送 `master`/`develop` 后，需要为 fork 发布新的 GitHub Release：版本 `0.4.0-rc.1`、完整 release note、npm tarball zip 资产，以及由 `Release Desktop` 工作流附上的四平台桌面安装包。

## 根因

常规发布，无代码缺陷。注意事项：本仓库版本号与上游 `0.4.0-rc.1` 相同（npm 同号包为上游官方构建）；本地 `dsh-v0.4.0-rc.1` 标签原指向上游合并提交；仓库同时配置 `upstream` 远端，`gh` 未显式指定仓库时会解析到 `deepseek-ai/deepseek-harness`。

## 解法

- **版本与发布提交**：合并上游后 468 个家族成员已统一为 `0.4.0-rc.1`，无需再跑 `release:dsh` 重写；先提交发布规格页并快进 `master`（`develop` 与 `master` 同点），`pnpm run release:verify --family dsh` 报告 468 个成员版本统一、发布顺序可解析（3 条 peer 声明依赖环内顺序提示为既有行为）。
- **构建与打包**：`pnpm run build:official` 通过 10 项门禁并写入官方客户端构建记录（绑定发布提交）；`pnpm exec tsx scripts/release/pack.ts --family dsh --out dist/npm` 清空旧输出并产出 468 个 `0.4.0-rc.1` tarball 与 `publish-order.txt`；`zip -9` 打成 `dist/dsh-0.4.0-rc.1-npm.tar.gz.zip`（约 80 MiB，469 项）。
- **release note**：写入 `tmp/release-notes-dsh-0.4.0-rc.1.md` 并作为 Release 正文，包含：上游 0.4.0-rc.1 的新增功能/体验优化/问题修复/其他变更（中文全集）、fork 定制能力保留与调整、升级与兼容性（破坏性 API 与迁移入口）、同版本号 npm 混装风险提示、验证结果、资产清单与已知问题（未签名桌面包）。
- **标签与发布**：本地 `dsh-v0.4.0-rc.1` 原指向上游合并提交，用 `git tag -f dsh-v0.4.0-rc.1 HEAD` 移回 fork 发布提交；`gh release create dsh-v0.4.0-rc.1 -R ReachForStar/dsh-studio --title "dsh 0.4.0-rc.1（定制版）" --notes-file ... --latest dist/dsh-0.4.0-rc.1-npm.tar.gz.zip` 在 `master` HEAD 新建远端标签并发布非 prerelease 的 Latest Release（桌面安装包内置更新源读取 `releases/latest/download`，prerelease 无法提供更新元数据）。
- **桌面工作流**：Release 发布与 tag push 各触发一次 `Release Desktop`（release 与 push 事件各一个运行），工作流设计为对 `linux-x64`、`win-x64`、`mac-arm64`、`mac-x64` 构建未签名安装包、`SHA256SUMS-*` 与平台更新元数据并附加到 Release；按用户指示暂不等待 CI（GitHub Actions 额度耗尽）。

## 涉及模块

- 发布脚本：`scripts/release/{verify,bump,pack,publish}.ts`、`scripts/build.ts`
- 工作流：`.github/workflows/release-desktop.yml`
- 版本与资产：`package.json`、各家族成员 `package.json`、`dist/dsh-0.4.0-rc.1-npm.tar.gz.zip`

## 复发预防

- `gh` 在本仓库默认解析到 `upstream`（`deepseek-ai/deepseek-harness`），所有 fork 发布命令必须显式带 `-R ReachForStar/dsh-studio`，否则会撞上游已有同名 Release。
- `gh release create` 不带 `--target`：远端 `master` HEAD 必须是发布提交，本地 tag 用 `git tag -f` 对齐该提交后由 `gh release create` 创建远端 tag；禁止强推远端 tag。
- Release 必须发布为非 prerelease 的 `--latest`，否则桌面端 `DSH_DESKTOP_UPDATE_RELEASES_URL` 的 `/releases/latest/download` 取不到更新元数据。
- 版本号与上游同号会带来 npm 同号混装风险，本页与 Release 正文均需明确提示使用本页 zip/安装包并隔离上游同号包；后续发布优先选择上游之后的版本号。

## 验证

- `pnpm run release:verify --family dsh`：468 个成员版本统一为 `0.4.0-rc.1`，发布顺序可解析。
- `pnpm run build:official`：10/10 门禁通过，客户端构建记录写入成功。
- `pnpm exec tsx scripts/release/pack.ts --family dsh --out dist/npm`：468 个 tarball + `publish-order.txt`，文件名均为 `0.4.0-rc.1.tgz`。
- `gh release view dsh-v0.4.0-rc.1 -R ReachForStar/dsh-studio`：已发布、非草稿、非 prerelease、为仓库 Latest，标题 `dsh 0.4.0-rc.1（定制版）`，正文 7556 字符，资产含 `dsh-0.4.0-rc.1-npm.tar.gz.zip`（82,852,513 字节）。
- `git ls-remote me refs/heads/master refs/heads/develop refs/tags/dsh-v0.4.0-rc.1`：与本地发布提交一致（本地与远端标签指向同一 fork 提交，不再指向上游）。
- 桌面安装包：Release 发布与 tag push 已各触发一次 `Release Desktop`；用户指示暂不处理 CI（Actions 额度耗尽），因此未等待工作流完成，当前 Release 资产仅含 `dsh-0.4.0-rc.1-npm.tar.gz.zip`。

## 关联

- 规格：[release-dsh-0.4.0-rc.1.md](../specs/release-dsh-0.4.0-rc.1.md)
- 上游合并：[upstream-merge-2026-12-28.md](upstream-merge-2026-12-28.md)
- 上一版发布：[release-dsh-0.2.3-alpha.4.md](release-dsh-0.2.3-alpha.4.md)
- 发布流程：[release-dsh-0.2.1-rc.3.md](release-dsh-0.2.1-rc.3.md)、[release-dsh-0.2.2-rc.4.md](release-dsh-0.2.2-rc.4.md)
