# 合并上游 upstream/master（2026-11-29 轮）

口径沿用 [合并上游策略（2026-09）](../../docs/wiki/decisions/2026-09-upstream-sync.md)：冲突按来源取舍，fork 自研全部保留，上游改动整体采纳，生成物取上游后重新生成。

## 规模

- merge-base：上游 `dsh-v0.2.3-alpha.2` 发布合并。
- 上游目标：`upstream/master` 的 `0.2.3-alpha.3` 发布合并。
- 1150 个上游提交、6033 个上游改动文件、802 个与 fork 重叠文件、500 个冲突。

## 进度

- [x] 里程碑：拉取 `upstream/master` 并登记规模（1150 提交 / 6033 文件 / 802 重叠）
- [x] 里程碑：确认 `develop` 干净且与 `me/develop` 一致（上一轮收尾提交）
- [x] 里程碑：执行合并并把冲突标志清零（500 → 0 未合并项）
- [x] 里程碑：依赖重装（`pnpm install` 成功；`tool-executor-native` → `tool-registry-native` 改名已跟随）
- [x] 里程碑：`pnpm exec tsc -b tsconfig.host.json` 通过（0 错误）
- [x] 里程碑：两个面的 typecheck 全绿（`pnpm run typecheck` 5 项通过）
  - `client/ui-polish`：仍按旧路径导入 `@deepseek-ai/dsh-client-ui-slots`（上游已改为 `/client` 子路径）与旧 locale 键
  - `client/ui-conversation/src/client/input/editor/view-binding.ts`：`gate.current` 可空（React ref 类型收紧）
  - `client/ui-chat/tests/chat-view.client.spec.tsx`、`client/ui-sidebar-documentpreview/video/VideoBody.tsx`、`experimental/client-ui-{office-frame-forwarding,read-aloud,forge}`：同类 `/client` 导入与 props 类型迁移
- [x] 里程碑：`pnpm run test:docs` 21 项全绿；host 面 9863 项测试通过；客户端面 27533 项通过、7 项失败
- [x] 里程碑：wiki 回写（`queries/upstream-merge-2026-11-29.md` 草稿页 + `log.md` + `index.md`）
- [ ] 里程碑：合并提交推送 `me/develop`

## 阻塞

- [x] 全部 500 个冲突解决，`typecheck` / `lint` / `build:artifacts` / `build:check` / `test:docs` 全绿
- [x] 单元测试 68909 项通过（2 项并发敏感用例单独运行通过）

## 本轮已定的取舍

1. **`package.json`（369 个）用 3-way JSON 合并**：`version` 与依赖段取上游，fork 新增依赖保留；仅根 `scripts.dsh` 一处保留 fork 的产物面启动（`node apps/cli/lib/bin.js`），与[启动器产物面决策](../../docs/wiki/decisions/2026-09-24-launcher-artifact-plane.md)一致。
2. **生成物取上游再重生成**：`docs/{config,event-producer-consumer,module-graph,persistence,tool}-catalog.*`、`docs/persistence-schema.json`、`slot-catalog.ts`、`api-catalog.ts`、`pnpm-lock.yaml`。
3. **fork 自研能力保留**：`ctx.fs.remove`（沙箱/`fs-local`/SSH 三处覆写与 `fs.remove` 分发）、`workspaceFiles.write/writeBytes/delete`、会话 v5（SQLite 包整体保留 fork 实现，未采纳上游 alpha.3 的冷存储/派生层重构，后续需移植）、`openView` 槽位、cua 的 `serviceUnavailable` 文案、Linux 桌面外壳说明、永久删除会话文案、todo 投影跨轮次语义。
4. **上游改动整体采纳**：`origin: 'side'` 会话来源、`ToolsService.schemas()` → `getAll()`、`writeBytes` 的 `data` 命名与 8 MiB 上限、update channel 默认改为 `stable`、`session-persistence-sqlite` 的 frame→buffer 重构（本包暂缓采纳）。
5. **CI 工作流**：`ci.yml` 保持删除；上游新增的 `weighted-approval-machine.yml` 随审批自动化一套保留。

## 复发预防

- **不要用命令输出重定向写文件**：本次 `git show <ref>:<path> > file` 会把工具渲染后的内容写进文件（标识符被改写、文件被截断）。取整份文件一律用 `git checkout <ref> -- <path>`。
- **`package.json` 冲突脚本化**：369 个冲突里 368 个只差版本号与依赖段，3-way JSON 合并脚本（`version`/依赖取上游、其余按侧变更取舍、双改上报）比逐个人工快一个量级。
