---
kind: upgrade-guide
description: "客户端包改为在 `/client` 子路径发布浏览器入口；包根不再导出组件，改名后的工具包取代 `tool-executor-*`。"
---

# 客户端入口迁到 `/client`，工具包改名

[English](guide.md) | 中文

## 变更

本次发布改了三处对外接口，每一处都会让仍写旧名字的调用方失效。

**客户端入口子路径。** `@deepseek-ai/dsh-client-ui-*` 包把浏览器组件移到 `<包名>/client`，包根只保留 Host 面，因此 `import { Button } from '@deepseek-ai/dsh-client-ui-primitives'` 不再解析到 React 组件。槽位契约、钩子与本地化文案都按同一规则拆分，`dsh-client-ui-slots`、`dsh-client-ui-dockkit` 与其他 `dsh-client-ui-*` 包一并生效。

**工具包改名。** `@deepseek-ai/dsh-tool-executor-native` 改为 `@deepseek-ai/dsh-tool-registry-native`，`@deepseek-ai/dsh-tool-executor-ptc` 改为 `@deepseek-ai/dsh-tool-registry-ptc`。不提供兼容别名：`cordis.yml` 或预置里写旧名会以模块缺失报错。

**工具与文件系统服务接口。** `ToolsService.schemas()` 移除，改用 `getAll()`，返回完整定义而不是 schema。`ctx.fs.writeBytes()` 的字节参数改名为 `data`（原为 `content`）；超过 8 MiB 或提供方无法写入字节时以 `FS_UNSUPPORTED_BINARY_WRITE` 拒绝。

受影响：从包根导入客户端组件的插件与剖面、命名 `tool-executor-*` 的组合、调用 `schemas()` 的工具注册表消费方，以及向 `writeBytes` 传 `content` 的文件系统调用方。

## 迁移

1. 浏览器侧导入一律加 `/client`：`@deepseek-ai/dsh-client-ui-primitives/client`。包根只保留 Host 面与该包明确声明的类型契约。
2. 在 `cordis.yml`、`cordis.patch.yml` 与所有预置里，把 `dsh-tool-executor-native` 改为 `dsh-tool-registry-native`，`dsh-tool-executor-ptc` 改为 `dsh-tool-registry-ptc`。
3. 把 `ctx.tools.schemas()` 换成 `ctx.tools.getAll()`，从每个条目读取 `definition.name`、`definition.description`、`definition.parameters`。
4. 把 `writeBytes` 的实参名改为 `data`；提供方可能无法写字节时处理 `FS_UNSUPPORTED_BINARY_WRITE`。
5. 运行 `pnpm run typecheck`：遗留的包根客户端导入会在类型检查阶段报缺失导出，而不是运行时才失败。
