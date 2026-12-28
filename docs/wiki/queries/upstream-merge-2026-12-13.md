---
title: 合并上游 upstream/master（2026-12-13，0.3.0-rc.1）
type: query
tags: [upstream-merge, 0.3.0-rc.1, exec-host 改名, agent-loop 移除 agents, session origin rewind]
created: 2026-12-13
updated: 2026-12-13
sources: []
status: active
---

# 合并上游 upstream/master（2026-12-13，0.3.0-rc.1）

## 一句话状态

上游 `0.3.0-rc.1` 已合入 `develop`：98 个冲突按来源取舍清零，依赖重装、`typecheck` 五门禁、`build`、`test:docs` 22 项与各面聚焦测试全部通过。

## 规模

- merge-base：上游 `0.2.3-alpha.4` 发布合并。
- 上游目标：`upstream/master` 的 `0.3.0-rc.1` 发布合并。
- 765 个上游提交、98 个冲突文件（含 `docs/` 生成物、`pnpm-lock.yaml`、`tsconfig.base.json`、`vitest.config.ts`）。

## 本轮已定的取舍

1. **生成物取上游再重生成**：`docs/{architecture,persistence-catalog,persistence-schema,tool-catalog,subsystems}`、`pnpm-lock.yaml`、`tsconfig.base.json` 先取上游，再运行 `gen-tsconfig-paths` / `gen-cordis-catalog` / `gen-tool-catalog` / `gen-persistence-catalog` / `gen-sdk-preset-patches` / `gen-third-party-notices` 重新产出。
2. **`environment → exec-host` 改名整体跟随**：`packages/experimental/{environment*,tool-environment,client-ui-environment}` 与 `packages/fs/fs-env` 的残留构建目录清除；`@reachforstar/dsh-ssh-local`、`tool-ssh`、`fs-sftp`、`subprocess-sftp` 等 fork 包继续保留。
3. **`agent-loop` 的声明式 `agents` 启动列表采用上游删除**：上游改为 `agents?: never` 并由 `ctx.agents` 创建/恢复；fork 的 `config-session-id.spec.ts` 随之删除。
4. **`SessionOrigin.rewind` 进入当前物理行**：fork 当前代写 V2 物理行，`session-format-v1-to-v2` 的 codec/validation 与 `session-format-v3-to-v4` 的 `assertReleasedHeader` 同步接纳 `rewind`；`session-persistence-jsonl` 的 round-trip 测试通过。
5. **`SessionProjectionRegistry` 新增 `sessionData` 依赖**：`fs-sftp`、`tool-ssh`、`tool-a2a`、`subagent-pi` 的测试在注册表之前补挂 `MemorySessionDataService`（loader 组合测试用 `PersistedSessionDataService`）。
6. **fork 的 Linux 桌面发布保留**：`desktop-auto-update-environment.mjs`、`desktop-upload-plan.ts` 取 fork 版本（支持 Linux AppImage 命名与 stable 镜像）；`retain-desktop-ci.ts` 过滤虚拟 `latest-linux.yml` 镜像，`desktop-publish-targets.ts` 的 Linux payload 名对齐 electron-builder 的 `linux-x64`。
7. **`vitest.config.ts` 按 fork 需求合并**：保留 Excalidraw 样式别名、POSIX 排除（含 SFTP 两包）、`tests/**/*.spec.ts`、本地 30s 预算与覆盖豁免清单，同时采用上游的 exec-host 改名与设备 hub 别名。
8. **`scripts/ci-workflow.spec.ts` 随 fork 放弃云 CI 一并删除**。

## 合并引入并已修复的缺陷

| 位置 | 现象 | 修法 |
| --- | --- | --- |
| `apps/desktop/scripts/desktop-package-environment.mjs` | 合并残留重复代码块、Linux 走 Windows 签名设置 | 全文取上游后补回 fork 的 unsigned 跳过与 Linux 提前返回 |
| `packages/client/ui-polish`、`ui-settings-general` | `@excalidraw` 的 CSS 不在 exports 中导致客户端测试整片失败 | `vitest.config.ts` 恢复 `excalidrawCssAlias`；`PRODUCT_SECTIONS` 按实际 roster 对齐 |
| `apps/desktop/tests/cli-launcher.spec.ts` | 工作区 `dsh-linux` 为 CRLF，shebang 解析失败 | 恢复 LF 行尾（`.gitattributes` 的 `eol=lf`） |
| `packages/bundle/base/package.json` | 取上游后丢失 `@reachforstar/*` 依赖 | 补回 `no-telemetry`、`ssh-local`、`tool-ssh`、`a2a`、`tool-a2a`、`fs-sftp`、`subprocess-sftp` |
| `packages/computer-use/cua-bundle` | 缺 `cua-driver-native` 与 `linux` 平台声明 | 补 optionalDependency 与 `dsh.bundle.platforms` |
| `packages/bundle/sdk-preset` | 缺 pi/xingchen 预设依赖、`tool-ssh` 同时出现在主机面 | 依赖补 4 项；`cordis.patch.yml` 禁用主机面 `tool-ssh` |
| `packages/telemetry/otel/src/probe.ts` | 中文 locale 下 `bash --version` 不匹配版本正则 | 探测子进程显式 `LC_ALL=C` / `LANG=C` |

## 复发预防

- **合并前先备份 `vitest.config.ts` 的 fork 段**：Excalidraw 别名、POSIX 排除、本地超时与覆盖豁免一旦被上游文件整体覆盖，表现为大面积「客户端 import 失败」而非合并提示。
- **改名类上游变更要同时清理三处**：`packages/` 目录残留（只有 `lib/`、`node_modules/` 的旧包会让 `gen-tool-catalog` 的目录扫描报错）、根 `package.json` 依赖、`tsconfig.base.json` 的 `@reachforstar` 手写别名。
- **`tsconfig.base.json` 里的 fork 别名是手写的**：`gen-tsconfig-paths` 只生成 `@deepseek-ai/dsh-*`，取上游文件后必须把 `@reachforstar/*` 与 fork 子路径补回，否则所有 fork 包测试以 `Cannot find module` 失败。
- **`git checkout --theirs` 对已 `git add` 的路径不生效**：冲突文件的整份取舍要在暂存前完成；一旦先 `git add` 了带标记的内容，后续只能从 `upstream/master` 重新取整份文件。

## 验证

- `pnpm install`：503 个 workspace 项目成功。
- `pnpm exec tsc -b tsconfig.host.json`：0 错误。
- `pnpm run typecheck`：5/5 门禁通过。
- `pnpm run build`：10/10 门禁通过。
- `pnpm run test:docs`：22/22 通过。
- 全量 `pnpm run test`：3,542 个测试文件通过 / 24 跳过；74,271 项通过 / 1 项既定期望失败 / 258 跳过 / 0 失败。
- 已知本地门禁红项（非本轮引入、fork 记录在案）：`verify-package-dependencies` 的 `isSurfaceEligibleType` 分类、a2a 包的 `verify-plugin-entry-exports` / `verify-typed-errors` / `verify-no-unknown-casts`、`deploy/a2a` 的裸 `tsc` 脚本。

## 关联页面

- 规格页：[upstream-merge-2026-12-13.md](../specs/upstream-merge-2026-12-13.md)
- 上一轮：[upstream-merge-2026-12-09.md](upstream-merge-2026-12-09.md)
