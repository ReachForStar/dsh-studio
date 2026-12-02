# 消除文档预览族 jscpd 克隆块（lane2）

基线：87 块（`/data/f/项目/deepseek-harness/tmp/dup/jscpd-report.json`），本路 13 块；结束后 74 块。

## 单元

- [x] 调研：客户端包互相依赖的合法性（`packages/client/tsdown.client.ts` 的 `dsh-client-bundle-purity` 明确拒绝跨插件值导入）
- [x] 里程碑：pdf 家族（8 块）的取舍结论落定 → 跨包共享受构建门禁阻断，四文件各持一份并登记债务
- [x] `ui-sidebar-documentpreview`：`docx/DocxBody.tsx` ↔ `pptx/PptxBody.tsx`（2 块）抽到 `office/OfficeDraftBody.tsx`
- [x] `ui-sidebar-documentpreview`：`face.ts` 内 `save`/`saveBytes`（1 块）参数化为 `writeThrough`
- [x] `ui-sidebar-documentpreview`：`image/ImageBody.tsx` ↔ `video/VideoBody.tsx`（1 块）抽到 `media-preview.tsx`
- [x] `ui-paper-reader`：pdf 四文件（assets/render/runtime/text，8 块）登记债务
- [x] `ui-paper-reader/src/http.ts` ↔ `ui-polish/src/background-service.ts`（1 块）登记债务
- [x] 里程碑：`pnpm run duplication` 74 块，本路文件全部消失，无新增克隆
- [x] 回归排查：`pdf-viewer.client.spec.tsx:113` `toHaveLength(2)` 失败
  - [x] 定性：基线既有 flaky（stash 回退改动后 6 跑 2 败；恢复改动后 5 跑 2 败，频率一致），不是本轮重构引入（本包只加了 `jscpd:ignore` 注释）
  - [x] 根因：`ready()` 只等到 1 个 `role=img`；第 2 页的 `requested` 由 effect 在下一提交中置真，两次 `setReady` 落在不同提交
  - [x] 修法：只加强辅助 `ready()` 的等待条件（等到 `document.numPages` 个 img），断言原样不动
- [x] 测试：`pnpm exec vitest run packages/client/ui-paper-reader/tests packages/client/ui-sidebar-documentpreview/tests` → 82 文件 / 925 项全过
- [x] 里程碑：`pnpm run build:artifacts`、`pnpm run typecheck`、`pnpm run lint` 实跑通过（lint 零红项）
- [x] 里程碑：单个提交落在 `refactor/dup-doc-preview`
- [x] 交付：新增收敛查询页、交叉链接两个实体页、补 index 与 log；`tmp/` 中间日志由 tmp-guard 自动清理
