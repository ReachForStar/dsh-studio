---
title: 插件入口值导出清偿：改走包内子路径（2026-12-02）
type: query
tags: [门禁, 插件入口, 子路径出口, 包面, fork, excalidraw]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 插件入口值导出清偿：改走包内子路径（2026-12-02）

## 问题

`pnpm run verify-plugin-entry-exports` 报 31 条：

- `packages/fs/tool-excalidraw/src/index.ts` 25 条值导出（`argumentError`、`EXCALIDRAW_ERROR_CODES`、`workspaceError`、`addImage`、`createElements`、`deleteElements`、`getElement`、`LAYOUT_ACTIONS`、`layoutScene`、`updateElement`、`createDrawing`、`deleteDrawing`、`updateDrawing`、`DEFAULT_DRAWING_ID`、`describeScene`、`DRAWABLE_TYPES`、`drawScene`、`exportScene`、`importScene`、`readScene`、`saveSceneParts`、`SCENE_DIRECTORY`、`screenshotScene`、`summarizeScene`、`writeScene`）。
- `scripts/plugin-entry-existing-exports.ts` 6 条陈旧登记：`@deepseek-ai/dsh-session-log-export` 的 `importSessionLogZip`、`SESSION_LOG_IMPORT_PATH`、`DEFAULT_SESSION_LOG_IMPORT_MAX_BYTES`，`@deepseek-ai/dsh-tools` 的 `repairArgs`，`@deepseek-ai/dsh-user-approval` 的 `evaluateApprovalRules`、`matchApprovalPattern` —— 这些符号的入口导出早已被移走，登记行却没跟着删，门禁按「列出的导出已不再被报告」判红。

## 根因

规则（[包面规则](../../../docs/defensive-patterns/package-surface.md#a-plugin-package-exports-what-the-loader-loads)）只允许函数插件入口导出 `name`/`inject`/`Config`/`apply`，外加其他包继承或抛出的 Service Definition 类与错误类型。`tool-excalidraw` 的入口在 fork 早期把场景/图形/元素三层实现整体再导出一次，既有的 6 个（`listDrawings`、`normalizeDrawingId`、`sanitizeScene`、`sceneTarget`、`SCENE_RELATIVE`、`sceneToSvg`）靠历史登记放行，其余 25 个在门禁引入后才暴露。登记表只记引入门禁前的既存债务，往里加行等于自批豁免，因此只能把值导出搬走。

## 修法

1. **搬进包内专门模块**：新增 `packages/fs/tool-excalidraw/src/internal.ts`（模块头 `@module @reachforstar/dsh-tool-excalidraw/internal`），显式再导出 31 个值导出与随行类型（`ExcalidrawErrorCode`、`LayoutAction`、`ExportFormat`、`SceneTarget`），逐模块对照 `errors.ts`/`elements.ts`/`drawings.ts`/`scene.ts`，不做 `export *`。根 `src/index.ts` 只留 Loader 四件套、`ExcalidrawToolError`（错误类，规则允许）与 `apply`。
2. **子路径出口走 tsc 产物面**：`package.json` 加 `"./internal": { "types": "./lib/types/internal.d.ts", "default": "./lib/types/internal.js" }`，`files` 补 `lib/types/**/*.js`（本包此前只发布 `lib/types/**/*.d.ts`，子路径的默认目标是 tsc 产出的 JS，缺这一行则装出来的包解析不到）。不碰 tsdown 配置，也不进 `scripts/check-workspace-constraints.ts` 的 `packageFileExtras`（那是 `lib/<name>.js` 独立打包产物才需要的）。
3. **源码面别名**：在 `tsconfig.base.json` 手写区（`// BEGIN generated package aliases` 之前）加 `"@reachforstar/dsh-tool-excalidraw/internal": ["./packages/fs/tool-excalidraw/src/internal.ts"]`；生成器只管裸包名，子路径必须手写。
4. **消费方**：`ui-polish` 的 `src/excalidraw-service.ts` 与 `tests/excalidraw-service.host.spec.ts` 改从 `@reachforstar/dsh-tool-excalidraw/internal` 导入（`listDrawings`/`normalizeDrawingId`/`sanitizeScene`/`sceneTarget`、`sanitizeScene`/`SCENE_RELATIVE`）。`scripts/gen-tool-catalog.ts` 只做 `ctx.plugin(ToolExcalidraw)`，不需要改。
5. **分类表随规格符变化**：`scripts/package-dependency-policy.ts` 的 `safeHostDependencyExports` 键从裸包名改成 `@reachforstar/dsh-tool-excalidraw/internal`，四个符号与分类不变。该表按「规格符 + 导出名」比对源码里的宿主运行时导入，键不改会同时触发「未分类导入」与「列出未使用的导出」两条。
6. **删陈旧登记**：删掉 `@reachforstar/dsh-tool-excalidraw` 整行（搬完后入口不再报任何值导出）与上面 6 条陈旧行；`session-log-export`、`tools`、`user-approval` 三行其余条目保留。

## 验证

- `pnpm run verify-plugin-entry-exports`：`223 function plugin and 121 service plugin entries satisfy …; 577 historical value export(s) remain listed`（0 problem，此前 31）。
- `pnpm run build:artifacts` 8 门、`pnpm run typecheck` 5 门、`pnpm run build:check` 2 门、`pnpm run lint`、`pnpm run verify-package-dependencies`（114 包）、`pnpm run test:docs`（21 门）、`pnpm run duplication` 0 块，全过。
- `vitest run packages/fs/tool-excalidraw/tests packages/client/ui-polish/tests packages/session-query/session-log-export/tests packages/interaction/user-approval/tests`：55 文件 / 1129 用例通过。
- `pnpm run constraints` 仍红 2 条（`privacy/no-telemetry` 仓库地址、`session-persistence-sqlite` 的 `files`），与本次改动无关；`pnpm run hygiene` 的失败集合同样与本改动无关（`publint` 对 `tool-excalidraw/lib/index.js` 报「引用了未发布的 `errors-*.js`/`render-*.js` 共享 chunk」，那是本包 `files` 只发 `lib/index.js` 的既有打包债，改动前后同样存在）。

## 复发预防

- 插件入口新增值导出一律先问「Loader 会读它吗」；不读就写进包内模块并用子路径出口，别往 `plugin-entry-existing-exports.ts` 加行。
- 子路径出口指向 `lib/types/<file>.js` 时，`files` 必须含 `lib/types/**/*.js`；只有自成 bundle 的 `lib/<name>.js` 才需要 `packageFileExtras`。
- 移动或删除入口导出时，同一改动里删掉登记行；跨包消费方与其依赖分类表的键（规格符）一起改。

## 涉及模块

- [Excalidraw 白板工具](../entities/tool-excalidraw-whiteboard.md)（本次搬移的主体）。
- [跨包运行时导出的重复安装分类](../decisions/2026-09-19-runtime-export-classification.md)（`safeHostDependencyExports` 的分类口径）。
- [fork Web 面板](../entities/fork-web-panels.md)（`ui-polish` 的画布路由消费方）。
