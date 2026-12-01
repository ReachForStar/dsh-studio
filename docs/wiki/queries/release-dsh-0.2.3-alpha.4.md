---
title: 发布 dsh 0.2.3-alpha.4（桌面修复与出厂去遥测）
type: query
tags: [release, 发布, 桌面, 隐私, 遥测]
created: 2026-12-01
updated: 2026-12-01
sources: []
status: active
---

# 发布 dsh 0.2.3-alpha.4（桌面修复与出厂去遥测）

## 问题

`0.2.3-alpha.3` 发布后暴露两个桌面版启动错误，并且「不带遥测」当时只是可选插件。这一版把它们变成默认行为。

## 解法

1. **版本**：`pnpm run release:dsh 0.2.3-alpha.4` 统一 440 个成员（比上游发布号领先一位，避免 npm 同号混装），脚本自行提交。
2. **门禁**：`release:verify --family dsh` → `build:official`（10 项）→ `release:pack`（440 个 tarball）→ 压成 `dsh-0.2.3-alpha.4-npm.tar.gz.zip`。
3. **发布**：`master`/`develop` 推到同一提交，打标签 `dsh-v0.2.3-alpha.4`，`gh release create --latest` 附上 zip；桌面安装包由 `Release Desktop` 工作流（release 事件与 tag push 各触发一次）构建后附上。

## 本轮修复

- **Cua Driver 原生库**：`@trycua/cua-driver` 用 `require.resolve` 拿到 `app.asar` 内路径，系统 `dlopen` 打不开。`asarUnpack` 覆盖 `@trycua/**`，并在打包时把三个库解析点都包一层 `unpackedLibraryPath()`；驱动已安装却找不到解析点时打包失败。
- **`computerUse` 重复注册**：两个可选包的行 id 统一成 `computer-use`。
- **macOS x64 冒烟超时**：`office-kit.timeoutMs` 提到 180000。
- **出厂去遥测**：新增 `@reachforstar/dsh-no-telemetry`；base/sdk-minimal/web-app 三个组合把 7 个遥测行全部标 `disabled: true`，插件负责剥离 `x-deepseek-harness-*` 头与 `dsh_*` 字段并拒绝遥测主机请求。

## 验证

`typecheck` 5 项、`lint` 0 错误、`test:docs` 21 项、`packages/bundle` 234 项、新包 5 项、`verify-cordis-config` 446 个配置全部通过；`--dump-config` 复核 web/sdk/sdk-minimal/headless 四个剖面，遥测行均为禁用、守卫行均在列。

## 复发预防

- 发布前先跑 `release:verify`：它一次列出所有版本落后的成员，fork 自研包不会随上游自动前进。
- 桌面安装包不要手工上传：`Release Desktop` 由 release 事件与 tag push 各触发一次，失败时用 `workflow_dispatch` 带 `release_tag` 从默认分支重建（重跑同一 tag 的 run 会检出旧提交，修不到）。
- 新增可选包时，检查它与既有包是否 insert 同一行 id；重复 id 会挂两次服务。

## 涉及模块

- 上一版：[发布 dsh 0.2.3-alpha.3](release-dsh-0.2.3-alpha.3.md)
- 组合与守卫：`packages/bundle/{base,sdk-minimal,web-app}/cordis.patch.yml`、`packages/privacy/no-telemetry/`
- 打包：`apps/desktop/scripts/{prepare-dsh,unpacked-library-paths.mjs,electron-builder-config.mjs}`
