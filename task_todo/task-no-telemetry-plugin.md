# 出厂自带 no-telemetry 插件（来源 scarletkc/dsh-no-telemetry）

## 已完成

- [x] 读取上游仓库：它是一个 bundle（`cordis.patch.yml` 禁用 6 个遥测行）+ 一个 fetch 守卫插件
- [x] 新建工作区包 `packages/privacy/no-telemetry`（`@reachforstar/dsh-no-telemetry`）：TypeScript 守卫、Schemastery `Config`（`blockedHosts`）、5 项单测、双语 README 与 i18n 记录
- [x] 接进出厂组合：`packages/bundle/base/cordis.patch.yml` 插入 `no-telemetry` 行，`base/package.json` 加依赖，`tsconfig.base.json` 加路径映射，`tsconfig.host.json` 加工程引用
- [x] `typecheck`、`lint`、`test:docs`（21 项）、新包与 bundle 单测全绿
- [x] 提交并推送 `master`/`develop`（已推送 master 与 develop）

## 未完成

- [ ] 阻塞：把 6 个遥测行在出厂组合里标成 `disabled: true`（原仓库 patch 的核心作用）。改动会让 `packages/bundle/base/tests/base.spec.ts` 的「每一行都可解析」断言与 `web-app` 的桌面条件断言失败，需要连同这两处断言一起改并复核 desktop/sdk 组合，尚未完成
