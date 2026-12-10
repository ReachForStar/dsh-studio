# DeepSeek Harness

[English](README.md) | 中文

本仓库是一个**论文工作台**：在同一会话里，把一篇论文从阅读、跑实验一直带到写作成稿。

它构建于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`dsh`）之上。DeepSeek Harness 是由 [DeepSeek AI](https://deepseek.com) 开发的开源 agent harness（智能体框架），提供**一切皆插件**的架构与 [Cordis](https://github.com/cordiverse/cordis)，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

文档：[https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## 论文工作台

工作台是左侧导航中的一等页面，四个阶段是四个独立子界面，由顶部标签切换：

| 阶段 | 工作台提供的能力 | 状态 |
|---|---|---|
| 阅读 | 工作台内嵌论文阅读器页面：按原始排版渲染上传的 PDF，保存文字高亮与笔记，把选中文字作为提问填入会话草稿，并可翻译选区或整篇论文。 | 已交付 |
| 实验 | 实验就是 harness 会话本身：工作台就地渲染当前会话，agent 在工作区运行训练与评测并把产物写在工作区。 | 已交付 |
| 写作 | LaTeX 面板发现项目、就地编辑 `.tex`、在临时镜像里用 xelatex 与 bibtex 编译、预览 PDF，并带一个作用于文件或选区的 AI 写作助手；被 `\includegraphics` 引用的工作区图片会补齐到编译镜像。 | 已交付 |
| 版本 | Git 面板覆盖工作区内的每个仓库：分支、工作树分组、逐文件 diff、提交信息生成、历史图，以及暂存、提交、推送、拉取、重置等常规操作。 | 已交付 |

## 相对官方版本的定制

### 星域多智能体（启明 + 天权 / 瑶光 / 天梁）

| 包 | 本分支新增 |
|---|---|
| [`@deepseek-ai/dsh-xingchen`](packages/xingchen/xingchen/README.zh.md) | 启明把会话路由到三个专家席——天权（架构与代码评审）、瑶光（缺陷复现）、天梁（交付计划）——经 `/review`、`/bug`、`/planning` 触发，在进程内作为子代理或经 A2A 对等端执行；席位答复以 assistant 角色进入转录。详见[星域路由](docs/subsystems/xingchen.zh.md)。 |
| [`@deepseek-ai/dsh-a2a`](packages/a2a/a2a/README.zh.md) | A2A 客户端：协议类型、直连 HTTP 派发，以及承载任务与事件回放的 Kafka 总线通道。 |
| [`@deepseek-ai/dsh-a2a-host`](packages/a2a/a2a-host/README.zh.md) | 本部署对外发布的 A2A 宿主端点，用于接收对等端请求。 |
| [`@deepseek-ai/dsh-tool-a2a`](packages/a2a/tool-a2a/README.zh.md) | 模型面向的对等端工具（`a2a_peers`、`a2a_send`），用于对话内派发。 |
| [`deploy/a2a/`](deploy/a2a/README.zh.md) | 本地联调栈：三 broker Kafka 集群、已迁入本仓库的三台 A2A 网关与 Web 应用，一条命令拉起且已运行则跳过。 |

### Pi 后端

| 包 | 本分支新增 |
|---|---|
| [`@deepseek-ai/dsh-pi-agent-loop`](packages/core/pi-agent-loop/README.zh.md) | 把 Pi 编码 agent 作为原生循环之外的第二会话后端，按会话选择。 |
| [`@deepseek-ai/dsh-subagent-pi`](packages/subagent/subagent-pi/README.zh.md) | 通过 RPC 模式把任务委派给 [Pi 编码 agent](https://github.com/earendil-works/pi) 的子代理提供方。 |
| [`@deepseek-ai/dsh-llm-pi-ai`](packages/llm/llm-pi-ai/README.zh.md) | Pi 后端使用的提供方路由与模型目录解析。 |

### Web GUI、工作区与工具

| 包 | 本分支新增 |
|---|---|
| [`@deepseek-ai/dsh-client-ui-polish`](packages/client/ui-polish/README.zh.md) | Web GUI 打磨：全局背景图片（上传上限 10MB，启用后结构面转为透明）、按模型单价估算每条已结算消息费用的会话统计浮窗（模型费率卡可编辑）、会话视图内的就地 Git 与 LaTeX 面板、内嵌 Excalidraw 白板标签页（与模型的工具共享同一场景）、可配置的自动压缩上下文阈值。 |
| [`@deepseek-ai/dsh-tool-excalidraw`](packages/fs/tool-excalidraw/README.zh.md) | 模型面向的白板工具——场景、图形、元素、布局、图片与导出操作，读写画布标签页渲染的同一批工作区场景文件。 |
| [`@deepseek-ai/dsh-client-ui-ssh`](packages/client/ui-ssh/README.zh.md) 以及 [`@deepseek-ai/dsh-remote-ssh`](packages/remote/ssh/README.zh.md)、[`@deepseek-ai/dsh-remote-fs-sftp`](packages/remote/fs-sftp/README.zh.md)、[`@deepseek-ai/dsh-remote-subprocess-sftp`](packages/remote/subprocess-sftp/README.zh.md) | SSH/SFTP 工作区：Web UI 内的交互式终端面板，以及共用同一 SFTP 接缝的远端文件系统与子进程提供方。 |
| [`deploy/brand/`](deploy/brand/README.zh.md) | Web 应用背景图资产，附布局带来的浅色主题可读性约束与各候选图所用的提示词。 |

## 核心特性

- **插件优先的架构。** 每一项能力——agent 循环、工具、沙箱、存储、Web UI——都是一个 Cordis 插件，由 `cordis.yml` patch 层组合而成。部署通过组合而非 fork 来选择自己的技术栈。
- **多运行表面。** 同一棵组合树驱动 [Web UI](docs/user/guide/index.zh.md)、CLI、一次性 headless 任务、ACP 自动化服务器、JSON-RPC SDK 与 Python SDK。
- **完整的 agent 栈。** 带持久化 JSONL 的会话、系统提示、工具注册表、agent 循环、子代理、后台任务、工作流定义与自动上下文压缩。
- **沙箱化执行。** bash/pwsh shell、带 Code Mode 的代码执行运行时、由 bwrap、Landlock 与 Seatbelt 支撑的进程约束接缝——每一项都由逐会话审批与沙箱策略守护。
- **工作区原生工具。** 带观察策略的文件系统读写编辑、git 工作流、模型与 UI 共享的 Excalidraw 白板、web 搜索与抓取、LSP 与技能注册表。
- **会话智能。** 投影读模型（会话统计、token 用量）、历史 SQLite 全文检索、谱系与关系查询、会话日志导出。
- **可扩展表面。** 逐会话组合的 agent 预设、可安装的 `dsh --profile` bundle patch 层、Claude Code 与 Codex 的 hooks 桥、MCP 服务器集成与自修改扩展。
- **用户平面。** 带文件后端的用户设置、凭据引用、人工反馈、目标、计划模式与交互式审批流程。

包清单见 [packages/README.zh.md](packages/README.zh.md)，各部分如何组合见 [docs/architecture.zh.md](docs/architecture.zh.md)。

## 开发者预览

DeepSeek Harness 处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

### 通过 `npm` 运行

安装 `Node.js`，然后运行：

```sh
npx @deepseek-ai/dsh web
```

该命令默认会在 `http://127.0.0.1:3080` 启动 Web UI，本机启动时还会用默认浏览器打开页面。通过 SSH 启动时只打印宿主机 URL，因为本地转发地址由 SSH 客户端或编辑器持有。传入 `--no-open` 可仅运行服务器而不打开浏览器。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

<a id="run-from-source"></a>

该路径安装的是官方构建；本分支的定制仅在本仓库源码中可用。

### 从源码运行

如需从仓库源码运行：

```sh
git clone https://github.com/ReachForStar/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` 会准备仓库产物。`pnpm dsh web` 运行构建入口并直接使用这些产物，不会重新构建；`pnpm run dsh:source` 则通过 tsx 运行 `apps/cli/src/bin.ts`，仅用于启动器自身的工作。

若要拉起整套本地评审／缺陷／计划栈——Kafka 集群、已迁入本仓库的 `deploy/a2a/gateway` 三台 A2A 网关与 Web 应用——使用栈启动器，它只启动尚未运行的部分：

```sh
cd deploy/a2a/gateway && npm ci && npm run build
cd ../../.. && pnpm run stack:up
```

`pnpm run stack:status` 报告各组件状态，`pnpm run stack:down` 停止启动器所启动的内容（加 `--kafka` 同时停集群）。详见 [deploy/a2a/README.zh.md](deploy/a2a/README.zh.md)。

## 社区与支持

- 通过 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 DeepSeek Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。

<table>
  <thead>
    <tr>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="https://cdn.deepseek.com/harness/readme/community-wecom-survey.png" alt="DeepSeek Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="https://cdn.deepseek.com/harness/readme/community-wechat-official-account.png" alt="DeepSeek Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 引用

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
