# 使用 Web UI

[English](index.md) | 中文

请先按照[根目录 README](../../../README.zh.md#run) 中的说明启动 Web UI；命令会打印其访问地址。本指南从服务器已经运行的状态开始。`dsh` 进程会把启动时所在的目录作为默认文件系统位置；全新的 Web UI 则不会选中任何工作区，你需要添加一个工作区。

本部署是文枢，一个论文工作台。一个工作区代表一篇论文；点击「新会话」会创建该论文的新会话并直接进入论文工作台。左侧导航的「论文工作台」入口也能随时打开同一页面，顶部五个标签对应五个独立子界面：阅读子界面内嵌论文阅读器，实验子界面就地渲染 harness 会话，写作子界面内嵌 LaTeX 面板，版本子界面内嵌 Git 面板，绘图子界面内嵌 Excalidraw 白板。切换标签不会卸载子界面，已打开的论文与滚动位置保持不变。Agent 与你共用这些阶段和同一个工作区。

## 配置模型

打开**设置 → 模型**，输入 [DeepSeek API 密钥](https://platform.deepseek.com/)并保存。模型路由会立即可用，不需要重启服务器。

[模型配置指南](./providers.zh.md)介绍其他提供方和自定义 OpenAI 兼容端点。

## 选择工作区

点击**选择工作区**，添加启动 `dsh` 时所在的项目目录，然后选中它。选中工作区前，会话输入框不可用。

## 运行任务

启动一个会话并发送：

> Summarize this repository and identify its main packages.

Agent（智能体）可以读取和编辑工作区文件、运行命令、委派工作并维护计划。如果根据当前权限策略，某项操作需要审批，Web UI 会先询问你。

## 继续使用

- [配置模型](./providers.zh.md)
- [在 Session 之间发送消息](../session-control.zh.md)
- [使用 Python SDK](./python-sdk.zh.md)
- [在反向代理之后发布 Web UI](./public-deployments.zh.md)
- [卸载 DSH 桌面端](./desktop-uninstall-cleanup.zh.md)
- [使用其他 CLI 模式](../../../apps/cli/README.zh.md)
- [开发插件](../develop/basic/index.zh.md)
