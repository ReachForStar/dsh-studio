# 出厂自带 no-telemetry 插件（来源 scarletkc/dsh-no-telemetry）

## 已完成

- [x] 读取上游仓库：它是一个 bundle（`cordis.patch.yml` 禁用 6 个遥测行）+ 一个 fetch 守卫插件
- [x] 新建工作区包 `packages/privacy/no-telemetry`（`@reachforstar/dsh-no-telemetry`）：TypeScript 守卫、Schemastery `Config`（`blockedHosts`）、5 项单测、双语 README 与 i18n 记录
- [x] 接进出厂组合：`packages/bundle/base/cordis.patch.yml` 插入 `no-telemetry` 行，`base/package.json` 加依赖，`tsconfig.base.json` 加路径映射，`tsconfig.host.json` 加工程引用
- [x] `typecheck`、`lint`、`test:docs`（21 项）、新包与 bundle 单测全绿
- [x] 提交并推送 `master`/`develop`（已推送 master 与 develop）

## 未完成

- [x] 里程碑：base 的 5 个遥测行、sdk-minimal 的 3 个遥测行、web-app 的两个使用事件行全部标为 `disabled: true`，sdk-minimal 也插入守卫行
- [x] 里程碑：改写两处断言——`base.spec.ts` 断言这些行禁用且守卫行在列，`web-app/tests/product-analytics.spec.ts` 改为「任何剖面都不启动使用事件收集」，`sdk-minimal.spec.ts` 的清单补上守卫行
- [x] 里程碑：复核四个剖面的载荷（`--dump-config`）：web/desktop、sdk、sdk-minimal、headless 的遥测行均为 `disabled: true`，守卫行四处都在
- [x] 里程碑：`bundle` 单测 234 项、`lint` 0 错误、`typecheck` 5 项、`test:docs` 21 项全绿
