# PTC 执行失败报告改述为模型代码位置

- [x] 里程碑：`prepareException()` 改为输出 `<名称>: <消息>` + `at model code line <行>[:<列>]`，丢弃 harness 帧与隐藏文件路径
- [x] 里程碑：`programFrame()` 同时识别 `.ptc-repl-<n>.js` 与 `ptc-program.js`，解析错误只有行号时也能渲染
- [x] 里程碑：更新 `bootstrap.spec.ts` 的 4 条期望，新增「只保留程序帧」用例；更新 `script-process.spec.ts`、`initialization.spec.ts` 的位置断言
- [x] 里程碑：`packages/ptc-runtime` 1208 项通过；`tool-registry-ptc`、`spill-policy`、`cua-mcp` 358 项通过；`lint` 0 错误、`typecheck` 5 项、`test:docs` 21 项全绿
- [x] 里程碑：提交并推送 `master`/`develop`
