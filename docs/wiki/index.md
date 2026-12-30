---
type: index
updated: 2026-12-29
---

# Wiki 索引

> 人工/Agent 显式查阅用的完整目录；会话中的导航由 wiki-memory hook 注入的目录树提供。格式：`[页面标题](相对路径) — 一行摘要`。

## 实体 entities

- [pi 后端（pi-agent-loop）](entities/pi-backend.md) — Pi 运行时作为 dsh 第二后端：职责、关键文件、上下游依赖与合并上游后的 API 适配。
- [llm-pi-ai（pi-ai 适配器与提供方路由）](entities/llm-pi-ai.md) — 提供方路由、模型目录解析链，以及无内置目录网关的运行期端点目录读取。
- [统计浮层（StatsFloat）](entities/stats-float.md) — 费用卡片的口径（当前工作区全部会话及其子会话）、数据源与两条计价路径；总 token、会话数、月度预算对比、当前会话 token 时间线、各会话成本行与宿主进程/系统读数（2 秒轮询），以及预算双 store 同步的原因。
- [A2A 栈（dsh-a2a / dsh-a2a-host / dsh-tool-a2a）](entities/a2a-stack.md) — 自研 A2A：协议层、宿主端点、对等端工具、状态网关与 Kafka 总线；零依赖、`contextId` 即会话 id、Loader default 导出踩坑、按 a2a-bridge 方案对接的两通道与 skill 契约，以及 `kafka-detect` 的启动与失败留证。
- [文档面板的编辑与保存（workspaceFiles.write）](entities/document-panel-editing.md) — 写接口的守卫与包含性、pane 级编辑器、Typert 产物需根构建重生成，以及 office 预览的 fflate 浏览器入口踩坑与构建期 builtin 守卫。
- [远端工作区 provider（fs-sftp / subprocess-sftp）](entities/remote-workspace-providers.md) — 基于 `ctx.sshSftp` 的远端 fs/subprocess：路径标识、版本与原子发布、终端 pid 发现，以及 Web 工作区不可用的踩坑。
- [fork Web 面板（ui-polish 的 Git/LaTeX/SSH/画布标签页）](entities/fork-web-panels.md) — 面板职责、`/git/*` 路由表（多仓库卡片、规则与生成模型、合并状态）、`ctx.fs` 接缝之外的守卫与编辑边界，以及文件面板去重。
- [LaTeX 面板（/latex 路由与 Overleaf 式编辑流程）](entities/latex-panel.md) — 项目发现/文件树/路径基准、xelatex+bibtex 临时镜像编译链路（含文件数/字节/单文件边界与缺失引用诊断）、字体与 tlmgr 安装、AI 写作的模型路由与安全边界。
- [工作区文件删除（ctx.fs.remove → workspaceFiles.delete → 右侧栏文件树）](entities/workspace-file-deletion.md) — 四层删除链的各层要点、父目录围栏与 `FS_NOT_EMPTY`，以及 `workspaceFiles/remove` 与客户端命名空间服务撞名导致整包启动失败、改方法名后必须重建两侧产物的踩坑。
- [星域多智能体协作（dsh-xingchen）](entities/xingchen-multi-agent.md) — 四角色划分、本地与 A2A 席位的配置判断、派发入口、会话投影与现有预设接线；2026-10-27 新增 `autoRoute` 自动路由（`enabled` + `holdRole`）接入 `agent/pre-step`。
- [本地 A2A 联调栈（deploy/a2a）](entities/local-a2a-stack.md) — 一条命令拉起 Kafka + 三网关 + Web；已运行则跳过、Kafka 停了自动重启、配置单一来源（`A2A_CONFIG`）与运行期日志位置；Linux 上 `sg docker` 提权、网关 `npm ci` 前置、9310 双占用让位规则。
- [论文阅读器（ui-paper-reader）](entities/ui-paper-reader.md) — 右侧栏 PDF 阅读页：宿主 `/paper-reader` 与 `/paper-reader/translate` 路由、PDF.js Worker 与内联资源、归一化高亮几何、选中菜单四项动作（提问填草稿不发送、翻译跟随会话模型路由流式译文）与 8 语言文案。
- [会话永久删除（SessionPersistence.delete → workspace/deleteSession）](entities/session-permanent-deletion.md) — 持久化接缝删除会话产物、注册表清理记账与归档/置顶引用、宿主命令与两次点击确认对话框；只删日志，不碰工作区文件。
- [Excalidraw 白板工具（tool-excalidraw 的 17 个模型工具）](entities/tool-excalidraw-whiteboard.md) — 场景/图形/元素/布局/媒体五组工具、`.dsh/excalidraw` 存储与 id 规则、进程内锁与原子写、Chrome 官方渲染接缝与覆盖率豁免。

## 概念 concepts

- [SSH/SFTP 能力接缝（ctx.sshSftp）](concepts/ssh-sftp-seam.md) — fork 自研接缝的三角色、包映射、`ctx.ssh` → `ctx.sshSftp` 改名原因，以及 `openExec`/PTY `command`/读取窗口三个新成员。
- [会话格式代际（相邻迁移链）](concepts/session-format-generations.md) — 代与相邻迁移包的关系、bump 判据与 surface 机制属结构性改动、旧代冻结，以及「新增一代」的落地顺序与两个实测踩坑。
- [会话内容宽度轴（--dsh-chat-content-width）](concepts/conversation-width-axis.md) — 记录区/dock/输入卡共用的宽度来源、用户偏好的钳制规则、顶部滑动条的位置与作用域，以及合并覆盖后重建的判据（工厂本地组件拿不到 locale 注入）。

## 源总结 sources

（暂无）

## 决策 decisions

- [合并上游 upstream/master（2026-09）](decisions/2026-09-upstream-sync.md) — 全量合并的来源取舍、`ctx.ssh` 让位、会话 v3 `backend` 字段、CI 与生成物处理；后续轮次补充全覆盖表的补行口径、持久化后继记录、环境前置三项，以及 2026-10-30 的新增必要抽象成员、跨 profile 一致性例外表、删包与删工作流的残骸处理。
- [实验能力可视化开关：沿用上游 OPTIONAL_BUNDLES 模式](decisions/2026-09-visual-experimental-toggle.md) — Browser Use / Computer Use / Auto review 成为可选 bundle，Web 插件页一键开关；用户专属配置不进 bundle。
- [画布工具迁移：并入 excalidraw-tools-mcp 的能力（2026-12-02）](decisions/2026-12-02-excalidraw-tools-port.md) — 只移植插件工具面（17 个）、`.dsh` 场景目录、Chrome 官方导出、多图形客户端配套与渲染器覆盖率豁免的取舍。
- [跨包运行时导出的重复安装分类（2026-09-19）](decisions/2026-09-19-runtime-export-classification.md) — 六条导出登记 safe 的逐条依据、分类与依赖分区的连带关系，以及四个客户端包 peerDependencies 收敛到 cordis 后的发布布局变化。
- [星域专家席经 A2A 抵达（2026-09-19）](decisions/2026-09-19-xingchen-external-specialist-seats.md) — 已被当前本地/A2A 可选席位模式取代；保留早期三个方案的取舍与后果。
- [客户端域分层与包元数据门禁（2026-11-13）](decisions/2026-11-13-client-domain-layering-and-package-metadata.md) — 资源导入不计入分层、按包 `layers.json` 声明共享层与无环 DAG、可选 bundle 与 Web 产品包的实验依赖例外、8 语言元数据与 `ConfigInput` 约定。
- [A2A 对接改用 a2a-bridge 方案（2026-09-20）](decisions/2026-09-20-a2a-bridge-scheme.md) — 双通道（直连 + Kafka 总线）、skill 契约、配置单一来源，以及不依赖跨仓本地包的理由。
- [启动器改用构建产物面（2026-09-24）](decisions/2026-09-24-launcher-artifact-plane.md) — 三个方案取舍；插件行永远由加载器解析到 `lib/`，故默认 `dsh` 改走产物面（新增 `dsh:source` 保留 tsx 向量），以及门禁与文档的连带更新。

## 规格 specs

- [会话快照基线债务清偿（test:snapshot 18 红 → 0 红）](specs/snapshot-baseline-debt-repair.md) — 问题陈述、验收边界、设计决策与验证方式；覆盖出厂禁用 apply_patch、Office 改名、连接器可执行位、侧车共享失效与压缩阈值漂移。
- [合并上游 upstream/master（2026-12-09）](specs/upstream-merge-2026-12-09.md) — 0.2.3-alpha.4 合并的验收标准、冲突取舍与验证方式。
- [合并上游 upstream/master（2026-12-13，0.3.0-rc.1）](specs/upstream-merge-2026-12-13.md) — 0.3.0-rc.1 合并的验收标准、冲突取舍与验证方式。
- [fork 定时工作流 plugin-compat-publish 每日失败](specs/plugin-compat-publish-fork-schedule-failure.md) — 上游内部 action 在 fork 不可解析的验收口径与处理方式。
- [合并上游 0.4.0-rc.1（2026-12-28）](specs/upstream-merge-2026-12-28.md) — 0.4.0-rc.1 合并的验收标准、设计决策与验证方式；保留 fork 自研能力并重生成生成物。
- [合并上游 0.4.1-alpha.1（2026-12-30）](specs/upstream-merge-2026-12-30.md) — 0.4.1-alpha.1 合并的验收标准、写 API/Blob/圆角规范的适配决策与验证方式。
- [发布 dsh 0.4.0-rc.1（定制版）](specs/release-dsh-0.4.0-rc.1.md) — 0.4.0-rc.1 发布验收标准、版本号同号说明、标签与 release note/资产口径。

## 查询沉淀 queries

- [客户端两门禁：依赖样式表的解析口径与消费者类型负控制夹具](queries/client-gates-stylesheet-and-consumer-types.md) — `verify-client-packages` 与 `verify-client-package-consumer-types` 的两处脱节：exports 只在 development/production 下声明画布 CSS 导致门禁读不到构建能编译的文件（构建与门禁改用同一份物理路径回退），以及合并上游时夹具的 package-root 拼写被整批改成 `/client` 使负控制失效；含反证方法与 `constraints` 两项既有债务。

- [qwen-code 能力采纳与回退](queries/qwen-code-capability.md) — 2026-11-11/12 落地的 11 项（Agent Plugins、工具检索、记忆、摘要、建议、推测、Arena、通道投递）与 2026-11-23 的回退方式；含保留事件声明与来源、未采纳项。
- [pi 能力采纳与回退](queries/pi-capability.md) — 2026-11-17/18 落地的 8 项（虚拟模型、分类器/图像、codemode、提示模板、输入三态、标签、检查点、handoff）与回退；pi 后端与 llm-pi-ai 不在本轮范围。
- [opencode 能力采纳与回退](queries/opencode-capability.md) — 17 项落点与回退：缓存保活、卡带、OpenAPI、尾部修复、Mermaid、输出续跑、fork 提示、参数修复、资源订阅、按轮来源、PTC 预算、日志导入、审批规则、连接池、侧问面板。
- [codex 与 ZCode 能力采纳与回退](queries/codex-zcode-capability.md) — 审批、钩子、压缩、记忆、按轮回滚、网络允许清单与 apply_patch 的落点与回退；未落地项只停留交接。
- [会话统计 Token 用量并入子会话与标题调用](queries/session-token-usage-subagents.md) — 胶囊、统计浮层与标题调用的用量口径：两路展开子会话，`session/title-llm-usage` 记录独立模型调用并进入 `tokenUsage`；含持久化确认与未覆盖边界。
- [论文阅读器翻译与会话永久删除](queries/paper-reader-translation-and-session-delete.md) — 已实现：`dsh-llm/route` 候选路由与 NDJSON 翻译、按页全文翻译与译文卡片，翻译跟随会话 `modelSelection` 路由（缺省用部署默认模型），且阅读页头部可在模型目录中自行固定翻译模型（`/paper-reader/models`，选择存浏览器）；`SessionPersistence.delete` + `workspace/deleteSession` 的删除链、拒绝码、二次确认与 100% 覆盖率验证。
- [回复延迟：codearts 上游排队导致每步等待](queries/session-command-followup-latency.md) — 慢时段首字 63–73 秒中排队 56–62 秒（`tries[].queued`），源自 `codearts` 提供方 `maxConcurrency: 1`；本地开销中位 18 毫秒，同账号兄弟模型同日首字 7.9 秒。
- [本机经 SOCKS5 代理推送 GitHub](queries/github-push-via-socks-proxy.md) — 直连 SSH 与 HTTPS 都不通时，用 `127.0.0.1:7890` 的 SOCKS5 加 `GIT_SSH_COMMAND` 完成推送；含只读核对与失败阶段分辨。
- [本机（Windows）合并与门禁踩坑](queries/windows-merge-gates.md) — tsconfig project reference、bsdtar 盘符、双语配对与生成器分类等失败的现象/根因/解法；含 2026-09-26 轮的 AMSI 崩溃、git 时限竞态、分组复跑法与 unknown-cast 基线重生成。
- [fork 客户端栈迁移到上游框架（2026-09-03）](queries/fork-client-stack-migration.md) — 自研 client runtime 退役、面板迁移与两条至今有效的 tsconfig 约定。
- [fork Web UI 修复与快照通道（2026-09-04）](queries/fork-web-ui-repairs.md) — 设置刷新/SSH 面板/模型页按钮/Web 金样漂移的根因与修复。
- [实验能力试验 profile（web-lab）与上游实验插件启用情况](queries/web-lab-profile-and-experimental-plugins.md) — Browser Use / Computer Use / Auto review / 远端工作区各自的前置、验证结果与边界，含 patch 替换语义与 Web 工作区路径校验两个踩坑。
- [pi 后端实现历程与去重/持久化修复（2026-09-05）](queries/pi-backend-implementation.md) — 四个实现阶段与两个用户可见缺陷的根因。
- [A2A v1.0.1 符合性缺口清单（已修）](queries/a2a-v1.0.1-conformance-gaps.md) — 按规范原文逐条核对出的 7 处 MUST 级偏离（推送错误码、扩展卡能力、终态任务三处行为、`A2A-Version` 头、contextId/taskId 校验）与 4 处细节（列表排序、artifacts 省略、游标分页、historyLength），2026-09-18 已全部修复，含修法、错误码映射与复现命令。
- [旧版 harness 拒读新版 fork 会话（session/title-llm-usage）](queries/session-unknown-event-across-builds.md) — 已发布的仅日志事件是必读成员，旧构建因此拒绝新版 fork 会话；`Session.append()` 新增仅日志事件的 `ignorable` 写入、标题包两条记录改用该标记，并说明历史日志须用声明该词汇的构建读取。
- [CUA 权限页在无提供方宿主上报服务缺失（2026-11-15）](queries/cua-permission-ui-without-provider.md) — 组合包在所有平台挂载客户端页、提供方却只有 darwin/win32，网关按端点解析服务后逐区重复 `gateway/service-unavailable`；修法为按平台门控客户端页 + 控制器把服务缺失收敛成一条组合事实。
- [lint 红项清零与本机测试预算（2026-11-15）](queries/lint-debt-clearance-and-local-test-budget.md) — 75 条 lint 红项按规则修正（断言/`any` 泄漏/void 箭头/废弃 API/格式）与 5 秒超时的根因：Linux 原生作用域每条命令约 150ms 的私有 runner 启动；给出全局 30 秒预算、git 夹具 60 秒上限与组件定时器清理。
- [fork 自研包的门禁红项清单](queries/fork-gate-debt.md) — doc-sync / lint / constraints / 依赖分类 / 覆盖率红项的现象、归属与修复方向；2026-10-30 复检补齐 `hygiene` 的 12 门清单，其中包元数据、客户端文案与文档相对路由三门已同日清偿；2026-11-15 复检把 `lint` 与本地测试超时两项一并清零；2026-11-23 起 per-file 覆盖率缺口改为 `vitest.config.ts` 的显式豁免清单，门禁转绿。
- [unknown 断言与空 catch 两门禁清偿（2026-12-02）](queries/fork-unknown-casts-and-empty-catch-clearance.md) — 157 条未登记 `as unknown` 的分布与修法（18 条源码改类型、39 条夹具就地替换、118 条夹具入基线），`--prune` 在仍有新增时拒绝写盘这一基线机制事实，以及 45 条空 catch 的具名/事实理由/单语句 `try` 处理（含宽 try 拆法与两处行为变化）。
- [客户端文案、包元数据与文档相对路由三门禁的清偿](queries/client-copy-and-locale-metadata.md) — 三门的判定规则、16 包 × 8 语言的元数据约定与 manifest 导出、5 处文案与 4 条路由的改法，以及 `-/X` 被当成斜杠命令 token 的踩坑。
- [CJS 客户端包共享 runtime chunk 导致 web boot 失败](queries/cjs-client-shared-runtime-chunk.md) — ui-polish 内嵌 Excalidraw 后 CJS 构建提升共享 `client.rolldown-runtime.js`，prologue 同步 require 模块表答不了；combo 携带同步闭包 + 相对 chunk 解析的修法与验证，组装启动夹具按同一函数排 chunk 的修复，以及压缩单行产物下改为整份扫描的闭包收集。
- [Git/LaTeX 面板重写的缺陷与修复（2026-09-19）](queries/ui-polish-git-latex-defects.md) — 六个缺陷：加载中误报合并、嵌套仓库合并状态读错仓库、多仓库 cwd 回落、LaTeX 读写路径基准、空文件写入被拒、AI 写作默认 provider 空结果。
- [星域包实现缺陷与新包门禁接线（2026-09-19）](queries/xingchen-review-fixes.md) — 九处实现缺陷的根因与修法、新 fork 包的 8 步门禁接线清单、仍未清偿项的归属。
- [星域预设不可见与普通消息没有回复（2026-10-02）](queries/xingchen-usability.md) — 入站 A2A Host 状态误用于隐藏本地预设（已修）；启明与 standard 在 `amax/c-y2/gpt-6-sol` 上的失败属于该路由上游，与专家派发无关，且既有会话不会随全局默认值换模型。
- [总线任务在 A2A 面查不到（a2a-bridge 实测）](queries/a2a-bus-task-visibility.md) — bridge 自身 CLI 经总线派发的任务同样不在任务表里，harness 侧靠事件流收尾故不受影响。
- [会话重载校验报错：assistant/message 空 model 来源（2026-09-24）](queries/session-reload-model-source.md) — 根因三层（校验过严/pi 后端记空/迁移搬运）、加载侧放宽 + 写入侧记真实模型的双层修法与真实数据验证。
- [会话格式 v4：席位答复以 assistant 角色进模型可见内容](queries/session-format-v4-landing.md) — 为何必须动会话格式、一代迁移包的确切清单，以及本次实施结果与实测踩坑（写入器曾为 v4，现为 v5）。
- [工具调度符号丢失导致任何工具调用崩溃（2026-09-24）](queries/tool-scheduler-symbol-duplication.md) — src/lib 两份 `dsh-tools` 各造一个同名 `unique symbol`，`ctx.tools[...]` 取不到调度器；改用 `Symbol.for` 并重建 `lib/`，含真实会话复现与 A2A 实测。
- [桌面版 A2A 状态页报 Kafka 不可用（asar 内 compose 路径）](queries/desktop-a2a-kafka-unavailable.md) — 打包后 compose 位于 `app.asar` 内、`docker` 子进程读不到路径（Electron 的 fs 能读），空 `catch` 又吞掉了原因；改为内容经 stdin 传入、固定项目名、回传失败类别与诊断，含 Electron 实测证据、状态页渲染修复，以及相关五个文件覆盖率追到每文件 100% 的注入点设计。
- [Windows 侧 .git 迁到 Linux 后 Lefthook 钩子安装被拒](queries/lefthook-hookspath-cross-platform.md) — `config.worktree` 与归属标记里的 Windows 绝对路径在 Linux 下既过不了 `isAbsolute()` 校验，又被 git 当相对路径解析成仓库根下的怪名字目录；三步就地修法与自查命令。
- [会话格式 v5 落地与 v4→v5 包的合并修复（2026-09-26）](queries/session-format-v5-landing.md) — `deferLoading` 与 tool-change 标签的迁移层越界、README 代际位移重建、v4 历史格式归档流程，以及 fork 自有 v4 日志读不出的遗留项；含 2026-10-15 合并上游时补的 v4 源准入词汇与 catalog 事实缺口。
- [合并上游 upstream/master（2026-10-15）](queries/upstream-merge-2026-10.md) — 用合并前 HEAD 工作树作基线区分「合并引入/预存/偶发」的判定口径、本轮三类修复（v4 源准入词汇、vfs-example 夹具代际、corpus 策略规格自洽）与 fork 私有包在位核对。
- [合并上游 upstream/master（2026-10-27，rc.3 同步）](queries/upstream-merge-2026-10-27.md) — 176 文件 / 441 块冲突：批量工具接口与 `Agent.model` 的 fork 适配、持久化 schema v1→v2 历史归档重编码、生成物重生成顺序、6 处合并丢失的 i18n 键，以及 88 条既有 lint 红项的归因；收尾快进 `master` 并推送 `me`。
- [合并上游 upstream/master（2026-10-18）](queries/upstream-merge-2026-10-18.md) — 0.2.1-rc.2 增量合并：20 个冲突按来源取舍、系统提示词快照经 refresh 重生成、基线工作树不可用时降级为「夹具 + 因果源码零差异」代码证据判定，以及本轮红灯归因清单。
- [合并上游 upstream/master（2026-10-29，0.2.2-alpha.2 同步）](queries/upstream-merge-2026-10-29.md) — 413 文件 / 534 块冲突（343 个纯版本号）：LiveShare 端点全覆盖表补 fork 端点、上游新函数不认 linux-x64、装配页 `/remote` 重写只认上游作用域、持久化后继记录补记与 Node/git/locale 三项环境前置。
- [合并上游 upstream/master（2026-10-30）](queries/upstream-merge-2026-10-30.md) — 351 个提交、67 个冲突文件；`ctx.fs` 三个新抽象成员与 `fs-sftp` 补齐、`ui-sidebar-files` 重写后的删除功能重建、SDK/Desktop 工具一致性例外登记，以及 8 处合并引入缺陷的修法。
- [合并上游 upstream/master（2026-11-08）](queries/upstream-merge-2026-11-08.md) — 926 个提交、148 个冲突文件；宽度滑块与桌面更新通道的逐块合并、8 处合并引入缺陷的修法、27 项 fork 修复的归属核对（仅 3 项由上游解决），以及插件化三类划分（整包能力可插件化，持久化格式/能力接缝/工具卡契约/宽度滑块/桌面外壳必须留 fork）。
- [合并上游 upstream/master（2026-11-12，0.2.2-rc.2）](queries/upstream-merge-2026-11-12.md) — 923 个提交、85 个冲突文件；office 改由 office-kit 承载、运行期提醒加 `<system-reminder>` 框架、Team 包迁移与账号包删除的 fork 适配，`filesFace` 七参重排与 `pending` 撞名处理，ui-theme 两条新样式门禁的清偿，「先删旧 v5 夹具再 refresh」让 `test:snapshot` 从 236 红降到 7 红的手法，以及合并后 fork 入口消失（ui-polish 压缩产物闭包、星域预设挂已删子入口）的复盘与修法。
- [合并上游 upstream/master（2026-11-15，0.2.2-rc.3 同步）](queries/upstream-merge-2026-11-15.md) — 94 个冲突全部解决并合入 `master`；剩余失败逐条判定为「测试按 v5/fork 语义适配」或「合并引入真实缺陷」（摘要回退吞掉图像卸载、目录签名两路不一致、btw 滚动条不回载、投递标记代际），目录与文档重生成、9 组双语配对重记、家族版本对齐到 `0.2.2-rc.3`，以及本机 git 重载用例的超时约束与复发预防。
- [合并上游 upstream/master（2026-11-18，0.2.3-alpha.2 同步）](queries/upstream-merge-2026-11-18.md) — 1753 个提交、630 个冲突文件（389 个包清单、371 个仅版本号）；设置页改为独立 `settings.section` 分区、MCP 客户端整包取上游后重接 fork 连接池与资源等待、SQLite 持久化移植到 v5 并实现 `delete`、v4 冻结词表接纳上游改名事件、`SystemPrompt` 新依赖导致的测试夹具补挂与重复挂载坑，以及 7 个待重录快照与双亲提交重排的复发预防。
- [合并上游 upstream/master（2026-12-09，0.2.3-alpha.4）](queries/upstream-merge-2026-12-09.md) — 737 个提交、158 个冲突；`Session` 实现拆到 `session-store` 后的 `ignorable` 移植、`backend` 物理行在 V5 编码器剥离再挂回、`ctx.fs.remove` 补回、React 19 的 `RefObject<T | null>` 放宽与过时类型回退映射删除、会话宽度滑块恢复，以及 typecheck/build/test:docs 与各面聚焦测试全绿。
- [合并上游 upstream/master（2026-12-13，0.3.0-rc.1）](queries/upstream-merge-2026-12-13.md) — 98 个冲突按来源取舍清零；`environment → exec-host` 改名整体跟随、`agent-loop` 声明式 `agents` 采用上游删除、`SessionOrigin.rewind` 进入 fork 当前物理行、`SessionProjectionRegistry` 补 `sessionData`；typecheck/build/test:docs 与聚焦测试全绿。
- [全量门禁清偿（2026-12-13）](queries/gate-clearance-2026-12-13.md) — doc-sync 44/44、hygiene 34/34：deploy/a2a 的 `tsc-compat`、`isSurfaceEligibleType` peer 分类、a2a 等 fork 包的门禁清册补登、三份 inventory 基线重生成（合并引入新增项为 0）、持久化历史分叉与 rewind 记录重生成、capability-seams 中英对齐。
- [全量套件并发抖动](queries/full-suite-concurrency-flakes.md) — exec-host 复制取消与 PTC 取消两例的全量并发抖动：轮询体把「尚未出现」表达为可比较值并显式给 30 秒上限；连续两次全量 0 失败。
- [合并上游 upstream/master（2026-11-29，0.2.3-alpha.3 未完成）](queries/upstream-merge-2026-11-29.md) — 1150 个提交、802 个重叠文件、500 个冲突；冲突已清零、Host typecheck 通过，客户端聚合面仍差 227 个类型错误故未提交；记录 package.json 脚本化合并、fork 能力保留清单与三个「批量并集」踩坑。
- [fork 发布 dsh 0.2.1-rc.2 的流程与门禁踩坑](queries/fork-release-dsh-0.2.1-rc.2.md) — verify/build:official/pack/zip/release 一条链的顺序要求：家族同版本、workspace:* 协议、构建记录绑定 HEAD，以及同名 tag 更新走删除+新建；2026-10-30 复核家族 391 个成员与上游同版本，无需改动
- [Linux 桌面 deb 安装包与 Release 工作流](queries/desktop-deb-release.md) — 四平台 Release 构建、Linux 蓝色鲸鱼及标准尺寸图标、客户端发布文件完整性与 ASAR Office 解析；含本机重打包的两个网络问题（坏代理拖垮 npm 下载、`@electron/get` 的 SHASUMS 行格式）与本地镜像做法；2026-10-27 补 Release 桌面包三触发（published / `dsh-v*` tag push / 手动 `release_tag` 补传）与按 target 校验非空；2026-11-17 补本机安装走 `pkexec` 的 polkit 弹窗授权（`sudo -n` 无凭据不可用）与装后自检。
- [Linux 上的 computer use 方案](queries/linux-computer-use-options.md) — 三条路径对比（原生 Cua Driver SDK／已装独立驱动的 MCP／浏览器车道），本机 X11 实测 42 个工具与真实窗口读取；2026-11-24 已把方案 A 接进 `cua-bundle`（平台加 `linux`、`cua-native` provider、opt-in e2e），并记下「实验包例外不能登记未落在默认产品面的 native provider」这条门禁行为。
- [Cua Driver 检测补全与入口迁移（2026-10-27）](queries/cua-driver-detect-and-placement.md) — 检测补齐安装器写入的稳定路径（`~/.local/bin`、`~/.cua-driver/packages/current`、Windows `LOCALAPPDATA`）并按 `X_OK` 判定，check 路由回报 `path`；安装入口从插件卡片 footer 迁到「计算机操作」详情页，安装后自动重检。
- [任务列表跨轮次消失与状态不回写（2026-10-27）](queries/todo-list-lifetime-and-status.md) — `todos` 投影不再在 `turn/start` 清空（`stateVersion` 2→3），列表跨轮次保留；状态仍归模型 `todo_write` 全量重写，描述追加轮次结束前回写纪律。
- [持久化历史分叉与来源种类补记（2026-10-27）](queries/persistence-history-fork-repair.md) — v5 记录快照重编码为 v2 布局、`action-card-status` 的 4 个共享根重排为 v5→action-card-status 消分叉、`assistant/peer-message` 来源联合新增 `action-cards` 补 `same-version` 记录；含「判断某根是否需记录要读门禁 tips」的复发预防。
- [发布 dsh 0.2.2-rc.4（上游 rc.3 之后的 fork 版本）](queries/release-dsh-0.2.2-rc.4.md) — 版本取上游之后的号避免 registry 同号混装；`release:dsh` 对齐 416 个成员、`build:official` + `pack` 产出 tarball zip 并发布为仓库 Latest；记录 Linux 桌面包改为本机打包上传（引擎缺失、asar 读不了非 ASCII 路径、pnpm 垫片、国内镜像与 pkexec 安装等本机前置）与 macOS x64 冒烟超时的重跑。
- [发布 dsh 0.2.1-rc.3（含四平台桌面安装包）](queries/release-dsh-0.2.1-rc.3.md) — 家族版本对齐→`build:official`→`pack`→`tag -f`→`gh release create`（不带 `--target`）的完整流程，同名 tag 上移、手打路径被显示层掩码引发的误判与 `git add -u` 绕法、桌面工作流双触发。
- [桌面未签名构建指向发布页的更新源（2026-10-27）](queries/desktop-github-release-update-feed.md) — `DSH_DESKTOP_UPDATE_RELEASES_URL` 让 unsigned 的 Windows/Linux 包带更新源、macOS 排除；含三种 GitHub 资产地址的实测状态（`releases/download` 404）、本地打包产出的 `nightly-linux.yml` 与应用内 `app-update.yml` 证据、以及「feed 依赖 Latest」的约束。
- [发布 dsh 0.2.3-alpha.3（合并上游 alpha.3 后的首个 fork 版本）](queries/release-dsh-0.2.3-alpha.3.md)
- [发布 dsh 0.2.3-alpha.4（桌面修复与出厂去遥测）](queries/release-dsh-0.2.3-alpha.4.md)
- [Excalidraw 渲染器：本机 Chrome 与 @excalidraw/utils 的依赖别名](queries/excalidraw-renderer-chrome-and-utils-alias.md)
- [持久化确认历史分叉与升代前置（2026-12-02）](queries/persistence-history-fork-and-format-bump.md) — 三处 `(前驱, 根)` 分叉的明细、67 处未确认更改中 24 处可 same-version、39 处需升代的证据，以及第 6 代格式所需的四项前置。 — 官方导出包按别名安装以避开 0.18.1 声明转发造成的类型错配、桥接页与懒启动/串行渲染/关闭语义、真实 Chrome 集成测试与升级复发预防。
- [文件系统族克隆块清零与接缝共享（2026-12-02）](queries/fs-duplication-and-seam-sharing.md) — 7 块克隆的处理（`decodeUtf8`/`decodeUtf8Stream` 改用接缝、`normalizeLiteralEdit`、`windowSpan`、`fenceWritableTarget`、`readStreamBytes`、`preflightWrite`），以及为何保持两份字面编辑匹配器、为何共享 helper 只能从 `dsh-fs` 包根新增导出。
- [文档预览族的重复度收敛（2026-12-02）](queries/doc-preview-duplication-convergence.md) — 13 块克隆的逐块处置：docx/pptx 正文样板与 image/video 预挂载状态抽成包内共享模块、`face.ts` 写完成续步参数化，pdf 四文件与 http 有界读取因客户端 bundle 纯性门禁与跨包依赖边登记债务；附「渲染用例 flaky 原本就在基线里」的判定证据与修法。
- [后端与传输族重复度清零（jscpd 87 → 69，2026-12-02）](queries/jscpd-backend-duplication-clearance.md) — 五路去重里后端这一路：`SubprocessRuntime` 基类收敛的类型错误根因与修法、逐块抽取方式、两处登记债务的理由，以及 subagent-pi real-product 的 okhsl 环境失败。
- [五路并行清零重复度（jscpd 87 → 0，2026-12-02）](queries/five-lane-duplication-clearance.md) — 五路 worktree 分工与合并顺序、跨包共享实现的三条接入面（插件根入口不许新增值导出、子路径别名手写、composite rootDir 禁源码子路径）、两处登记债务的理由、子智能体超时后的恢复手法，以及重构后必须重跑的 `gen-doc-graphs`／`gen-config-catalog`。
- [第 6 代会话格式发布与 hygiene 全清偿（2026-12-02）](queries/session-format-v6-and-hygiene-clearance.md) — 三处分叉按记录快照而非提交日期重排、V5→V6 为何是同一性转换、SQLite 存储代际的首次写入升级，以及 10 门 hygiene 红项各自的根因与修法。
- [插件入口值导出清偿：改走包内子路径（2026-12-02）](queries/plugin-entry-exports-internal-subpath.md) — 31 条门禁红项（`tool-excalidraw` 的 25 个值导出与 6 条陈旧登记）的修法：`src/internal.ts` + `/internal` 子路径 + `files` 补 `lib/types/**/*.js` + `tsconfig` 手写别名 + `safeHostDependencyExports` 键改为子路径；含既存 `constraints`/`publint` 红项的归因与复发预防。
- [publint 发布面清偿：exports 子路径与 files 对齐（2026-12-02）](queries/publint-publication-surface-clearance.md) — 门禁的发布面组装规则与消息分级（只有 `error` 与相对 import 闭包让退出码为 1）、13 个 fork 包补 `src`、tool-excalidraw 的哈希 chunk 漏发布、claude-code-mods 的 `examples` 与 `packageFileExtras` 登记、三个包的 `engines.node`，以及 `sideEffects` 与 `agent-preset` 嵌套模板 `exports` 两条不改的理由。
- [会话快照基线债务清偿（test:snapshot 18 红 → 0 红，2026-12-02）](queries/snapshot-baseline-debt-repair.md) — 14 个夹具陈旧的四处变化根因（出厂禁用 apply_patch、Office 改名、连接器可执行位、A2A/SFTP 入列）与对应修法，以及 4 个压缩场景合成 `contextWindow` 随工具集变大而失效的调参修法；含「最高代际即脚本来源」的第三个实例。
- [fork 上 plugin-compat-publish 定时任务每日失败（2026-12-16）](queries/plugin-compat-publish-fork-schedule-failure.md) — 上游内部 action `deepseek-harness-check` 在 fork 不可解析，schedule 每天报红；在 Actions 设置层禁用（state `disabled_manually`）而非删文件，避免上游合并复活；另附 specs 页记录验收口径。
- [合并上游 upstream/master（2026-12-16，0.3.0-rc.3）](queries/upstream-merge-2026-12-16.md) — 355 个上游提交、149 个冲突；CUA 迁入 builtin、SQLite 保留 fork frame 设计并接 continuation、客户端统计改读新快照面、上游新门禁的 fork 数据补齐与快照 sidecar 收敛；记录全量验证、Web 套件剩余失败修复与 3 项阻塞（voice 客户端 UI、WebKit 超时）。
- [Web 全量套件剩余失败修复（2026-12-17）](specs/web-e2e-full-suite-repair.md) — telemetry/feedback/session-log 恢复采集断言、fork UI 几何与文案适配、scaffold 客户端依赖软链、forge worktree 移入工作区、voice 用例遮蔽本机密钥；验收标准与剩余阻塞记录。
- [WebKit 下模型菜单 Tab 聚焦挂起](queries/web-e2e-webkit-focus-scroll-hang.md) — WebKit 在 Tab 键分发期间执行 React 布局效应的 `scrollIntoView` 时渲染进程挂起；逐段替换焦点/滚动调用的定位过程、排除项清单与本机 libavif 准备方式。
- [合并上游 upstream/master（2026-12-18，0.3.0-rc.4）](queries/upstream-merge-2026-12-18.md) — 73 个上游提交；4 个模块头注释冲突保留 fork 侧；上游删除 workflow/ralph 系列后清理 4 处 `workspace:*` 残留与 preset 插件行；根 `package.json` 三个重复键去重；3 个 fork 包版本对齐 rc.4；362 个 v6 快照重生成；session format 保持 V6（fork 合并前已是 V6，回退 V4 会破坏 rewind/side 与 backend）；typecheck/build/test/hygiene/doc-sync/test:docs/test:web:ci 全绿。
- [合并上游 upstream/master（2026-12-28，0.4.0-rc.1）](queries/upstream-merge-2026-12-28.md) — 874 个提交、658 个初始冲突；持久化删除统一走 `reserveDeletion`、AgentFactory 取上游单入口并保留 fork 多后端、workspace-files 写入/删除重接、生成物与快照重生成、Web 套件剩余失败修复。
- [合并上游 upstream/master（2026-12-30，0.4.1-alpha.1）](queries/upstream-merge-2026-12-30.md) — 356 个提交、112 处冲突；写 API 采纳上游 `FsWriteOptions` 并适配 fork 调用点、workspace-files 融合写方法与 hostId 分块读、RPC Blob 载体的 fork 预览体适配、圆角规范与 preset `availability` 融合；worktree 基线判定既有失败。
- [发布 dsh 0.4.0-rc.1（定制版）](queries/release-dsh-0.4.0-rc.1.md) — 468 个成员版本统一、`build:official` + 468 tarball zip、同名上游标签迁移与 `gh -R` 仓库解析坑、同版本号 npm 混装提示、非 prerelease Latest 发布与桌面工作流触发（CI 按用户要求未等待）。
