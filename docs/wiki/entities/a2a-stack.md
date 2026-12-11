---
title: A2A 栈（dsh-a2a / dsh-a2a-host / dsh-tool-a2a）
type: entity
tags: [a2a, 协议, 跨 agent, 出站调用, fork 扩展]
created: 2026-09-17
updated: 2026-12-11
sources: []
status: superseded
---

# A2A 栈（dsh-a2a / dsh-a2a-host / dsh-tool-a2a）

> 本页描述的能力已于 2026-12-11 整体删除，见[删除 A2A 全栈](../decisions/2026-12-11-remove-a2a.md)。页面保留为过程记录。

fork 自研的 Agent2Agent 支持，位于 `packages/a2a/`，三个包都是 `@reachforstar/*`（不进上游文档图生成器）。设计取舍见 [Agent Note](../../../.agents/notes/implemented/feature/2026-09-17-a2a-endpoint-and-peers.md)。

## 包与职责

| 包 | 职责 | 关键文件 |
| --- | --- | --- |
| `@reachforstar/dsh-a2a` | 协议层与对等端接缝：A2A v1.0.1 线协议类型、请求处理器与监听器、客户端、内存任务表、Kafka 总线、桥配置装载、`a2a` 服务 | `src/{schema,server,client,task-store,bus,bridge-config,index}.ts` |
| `@reachforstar/dsh-a2a-host` | 宿主端点：构建 agent card、绑定监听器、以会话为后端驱动一轮 | `src/{index,executor,card}.ts` |
| `@reachforstar/dsh-tool-a2a` | 面对模型的两个工具：`a2a_peers`、`a2a_send` | `src/index.ts` |
| `@reachforstar/dsh-a2a-status` | Host Remote 网关：查询 `a2a-host` 监听状态与 Kafka 就绪情况，并回传失败类别与诊断 | `src/{index,types}.ts` |
| `@reachforstar/dsh-client-ui-a2a-status` | 浏览器半：设置页「A2A 服务」分区与 `ctx.a2aStatus` store | `src/client/*` |

接线位置：`packages/bundle/base/cordis.patch.yml` 挂 `a2a` 与 `tool-a2a`；`packages/bundle/web-app/cordis.patch.yml` 挂 `a2a-host`（`port` 取 `DSH_A2A_PORT`，默认 9310；`apiKeyEnv: DSH_A2A_API_KEY`）。入站密钥不再在 patch 里内联环境变量：`dsh-a2a-host` 在绑定前经 `ctx.credentials` 解析 `apiKeyEnv`，拿不到值时警告并按未认证服务，同时从卡片上撤掉鉴权声明，避免对等端以为会被校验。

## 关键设计

- **零第三方运行时依赖**：服务端与客户端只用 `node:http`；不用官方 SDK（会带入 gRPC/protobuf 与 Express 形状的服务端）、不用消息中间件。协议面自己拥有。
- **任务标识 = 会话 id**：A2A `contextId` 直接作为 dsh `SessionId`（`SessionId` 仅 brand，无格式校验），因此复用 `contextId` 即续接同一会话。端点因此视为可信调用方，以部署级凭据（`apiKeyEnv` 经凭据接缝解析，或字面量 `apiKey`）作信任边界。
- **完成信号**：以持久事件 `turn/end` 判定一轮结束，而不用空闲启发式；执行器只消费自己那条 `user/message`（按 `requestId` ↔ `source.rpcId` 比对）之后的帧，避免与别的客户端并发驱动的轮次串台。
- **截断上报**：客户端要求每次流式尝试以终态状态帧收尾；流未给终态就关闭时报 `stream ended without a terminal frame`，而不是静静返回。首帧之前断连仍重试一次（尚未看到任何帧，重试不会重复工作），已经收到帧之后的断开则原样上报。写假服务器夹具时要记得给终态帧，否则会先撞上这条判定。
- **端点自带监听器**：默认绑定 `127.0.0.1:9310`，而非挂在浏览器服务路径前缀下——对等端按 `origin + /.well-known/agent-card.json` 发现，前缀会迫使每个对等端额外配置卡片路径。`apply` 等待绑定完成，端口占用会让组合直接失败。
- **对等端只来自配置**：模型工具不能注册对等端，出站调用被限制在运维批准过的端点内。
- **任务表不落盘**：至多 500 条、淘汰最旧终态任务，重启即忘；持久历史在会话日志。
- **推送到点拒绝**：四个 push-config 方法返回 `-32003 PUSH_NOTIFICATION_NOT_SUPPORTED`，不假装支持；卡片只声明 JSONRPC 绑定，未声明 `extendedAgentCard`，故 `GetExtendedAgentCard` 回 `-32004`。
- **v1.0.1 符合性（2026-09-18 补齐）**：发往终态任务的消息与订阅终态任务回 `-32004`、取消终态任务回 `-32002`（`SubscribeToTask` 的拒绝抢在 SSE 头之前，错误走 JSON-RPC 应答）；`A2A-Version` 头由 `A2A_PROTOCOL_VERSION` 单一常量拥有（客户端发 `1.0`、服务端只收 `1.0`、缺省/空按规范视为 0.3 并回 `-32009`）；`ListTasks` 按 status timestamp 降序 + base64url 游标分页、`includeArtifacts: false` 整体省略 artifacts（行类型 `A2ATaskRow`）；`historyLength: 0` 省略 history；`contextId` 与 `taskId` 不匹配回 -32602。明细与修法见 [符合性缺口页](../queries/a2a-v1.0.1-conformance-gaps.md)。

## 踩坑

- **Loader 的 `unwrapExports` 会吃掉带 default 导出的模块**：三个包最初都写了 `export default apply|Service`，结果是 `inject` 与 `Config` 被静默丢掉，启动时报 `tool-a2a: cannot get property "tools" without inject`、 `a2a: Cannot read properties of undefined (reading 'peers')`。 修法：**不写 default 导出**，只导出 `name` / `inject` / `apply`（`vendor/loader/src/index.ts` 的 `unwrapExports` 执行 `exports.default ?? exports`）。详见[事故记录 0001](../../../docs/postmortem/0001-acp-default-export-drops-inject.md)。
- **新包必须登记进 `tsconfig.host.json`**：否则类型感知 lint 拿不到 tsconfig program，`packages/*/*/src` 下的值全被当成 `any`，冒出一大片 `no-unsafe-assignment` 假报错（登记后同一批文件立即干净）。
- **`vi.mock`/测试里的 `expect.any(...)` 传入对象字面量会被 `no-unsafe-assignment` 命中**：仓库既有做法是就地加 `as string`（见 `packages/api/session-controller/tests/agent.host.spec.ts`）。

## 与 a2a-bridge 的关系（2026-09-20 起）

本栈按 [a2a-bridge](https://github.com/ReachForStar/a2a-bridge) 的方案对接：harness 只做**调用方**，三个专家 backend（pi `9310` / claude-code `9320` / opencode `9330`）由 bridge 的三网关提供。对齐点：

- **配置单一来源**：`a2a` 行的 `bridge.configPath`（默认取 `A2A_CONFIG`）指向 bridge 的 `config/config.json`，三个 agent 的端口、各自的 skill、Kafka topics 全部从该文件读；只有 `configPath` 与 `agent`（本机在总线上自称的名字，默认 `dsh`）是本地配置。空 `bridge` 段等于不派发，不报错。
- **两通道**：`mode: direct` 走 JSON-RPC 流式（同步、能等答案）；`mode: bus` 把任务发到 `a2a.task`（key=taskId），发完即返回，`wait: true` 时订阅 `a2a.event`（key=contextId）等终态。事件订阅先于投递，避免新消费组从最新位点起读而丢首帧。
- **skill 契约**：派发消息带 `metadata.skill`（如 `code-review` / `coding` / `analysis` / `code-dev` / `repo-maintenance`），对端据此收紧工具白名单；`ctx.a2a.skills(agent)` 从桥配置的技能映射里读出可选值（pi `code-dev`/`repo-maintenance`/`analysis`；claude-code `code-review`/`coding`；opencode `code-review`/`coding`/`analysis`）。
- **总线的投递语义**照搬 bridge：taskId 幂等去重、失败 `attempt+1` 重投、超过 `maxAttempts` 或每任务超时进 `a2a.dlq`、消费者崩溃自恢复、启动等消费组 `Stable` 再返回。
- **进度回传（2026-09-22）**：`ctx.a2a.dispatch` 请求可带 `onProgress(progress: { state?, text })`，报告的是**累计**状态与文本（text 是工件拼接后的全文，不是增量）。`direct` 通道逐帧转发：`statusUpdate` 在状态变化时上报，`artifactUpdate` 每帧上报；终态无工件时取状态消息里的文本补报。`bus` 通道逐事件转发 `a2a.event` 的 `status-update`/`artifact-update`/`terminal`。直连通道的报告器在 `for await` 流内抛出会让派发失败（fast-fail）；总线通道的报告器在消费处理器里被 try/catch 包住（文档明示那是进度通道不是任务记录）。不传回调则行为与原来完全一致。

## Kafka 就绪探测（`kafka-detect`）

`dsh-a2a-host` 导出 `ensureKafka`，由 `dsh-a2a-status` 在构造时后台调用，不阻塞启动。顺序：`A2A_BUS_BOOTSTRAP` 环境变量 → 已运行（TCP 探测三个 broker）→ 本机 `docker compose` → WSL → 放弃。

- **compose 内容经 stdin 传给 docker**：打包后 compose 位于 `app.asar` 内，交给外部进程的路径读不到；内容由本进程读出后写入 `docker compose -f -` 的 stdin。项目名固定 `kafka`，与 `deploy/a2a/kafka` 共用容器与数据卷。
- **失败留证**：结果带 `failure`（`no-runtime` / `start-failed` / `not-listening`）与 `detail`（退出码与 stderr），空 `catch` 会吞掉可排查线索。排障记录见 [桌面版 Kafka 不可用](../queries/desktop-a2a-kafka-unavailable.md)。

## 已知限制与待办

- gRPC / HTTP+JSON 绑定未实现，卡片也未声明。
- 严格版本：只服务 `A2A-Version: 1.0`，不带版本头（= 0.3）的调用方被 `-32009` 拒绝。
- 无推送通知；模型侧 `a2a_send` 等整轮结束，不向模型流式输出。
- **每个被委派的 A2A 席位没有自己的超时**：`seats.<role>.timeoutMs` 只约束 `local` 席位；A2A 席位靠对端网关的 `taskTimeoutMs`（bridge 默认 600s）收尾，对端不响应时会一直等。
- 总线通道的 `GetTask` 可见性依赖 bridge 网关是否把总线任务并入 A2A 任务表：2026-09-20 实测 bridge 的 cc 网关**没有**并入（其自身 CLI 的 bus 派发同样查不到），详见[总线任务可见性实测](../queries/a2a-bus-task-visibility.md)。
- 只处理文本 part；文件与结构化 part 不翻译。
- 覆盖率：`packages/a2a/*/src` 约 96% 语句 / 88% 分支，剩余为可选配置的 `? :` 分支，追 100% 需补组合用例。例外是本次修复触及的 `a2a-host/src/kafka-detect.ts` 与 `a2a-status/src/index.ts`：两者已按每文件 100% 补齐，并与客户端两个文件一起实测四项全绿；`kafka-detect` 靠 `probe` / `dockerAvailable` / `wslAvailable` 三个同形注入点驱动，细节见[桌面版 Kafka 不可用](../queries/desktop-a2a-kafka-unavailable.md#覆盖率追到-100同日)。
- Kafka 就绪只到端口层：`kafka-detect` 用 TCP 探测判断可达，不校验分区、ISR 与主题配置。

## 关联

- [会话宽度轴](../concepts/conversation-width-axis.md) 同属本批 fork 改动。
- 上游文档图生成器只收录 `@deepseek-ai/dsh-*`，故 `apps/cli/composition.md` 不含本栈。
