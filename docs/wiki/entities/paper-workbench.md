---
title: 论文工作台（ui-polish 的 paper 标签页与实验面板）
type: entity
tags: [论文工作台, 实验, 面板, ui-polish, conversation-view, 运行台账]
created: 2026-12-10
updated: 2026-12-10
sources: []
status: active
---

# 论文工作台（ui-polish 的 paper 标签页与实验面板）

## 职责

`@reachforstar/dsh-client-ui-polish` 在会话视图注册 `paper` 标签页（`conversation.view`，`order: 15`，排在 Git 之前），把一篇论文带到三个阶段：

| 阶段 | 承载物 | 位置 |
| --- | --- | --- |
| 阅读 | `@reachforstar/dsh-client-ui-paper-reader` 的右侧栏页 | 经 `ctx.sidebarRight.openTab('paperReader')` 打开 |
| 实验 | `src/client/ExperimentPanel.tsx` + `src/experiment-service.ts` | 壳内就地渲染 |
| 写作 | 同包的 `LatexPanel` | 壳内就地渲染 |

实验段新增六条宿主路由（`/experiment` 前缀），以工作区约定 `experiments/<run-id>/` 存储运行记录。

## 关键文件

| 文件 | 职责 |
| --- | --- |
| `src/client/PaperWorkbenchPanel.tsx` | 壳：三个阶段标签、阅读段的介绍与「打开论文阅读器」按钮、实验段与写作段的挂载 |
| `src/client/ExperimentPanel.tsx` | 运行列表、启动表单、停止、日志（stdout/stderr 切换）、产物图库与状态徽标 |
| `src/client/experiment-client.ts` | `/experiment/*` 的类型化 fetch 封装 |
| `src/experiment-service.ts` | 宿主半边：运行注册表、子进程生命周期、有界日志尾部读取、产物遍历与读取、路由分发 |
| `src/index.ts` | 注册 `/experiment` 前缀路由与每条 fiber 一个 runner；fiber 释放时向存活子进程发信号 |

## 工作区约定

`<workspace>/experiments/<run-id>/`，`run-id` 为 `<date>-<time>-<4 hex>`（本地时间）：

| 路径 | 内容 |
| --- | --- |
| `run.json` | `{ id, command, startedAt, finishedAt?, exitCode?, status }`，`status` 为 `running`/`completed`/`failed`/`stopped`；写入经临时文件 + `rename` 原子替换 |
| `stdout.log` / `stderr.log` | 子进程的原始输出流 |
| `artifacts/` | 运行产物；命令通过环境变量 `DSH_EXPERIMENT_DIR` 取到本 run 目录 |

## 路由

| 路由 | 方法 | 作用 |
| --- | --- | --- |
| `/experiment/list` | GET `?cwd` | 列出该工作区的运行，新到旧，附带 `live` |
| `/experiment/start` | POST `{cwd, command}` | 创建运行目录并在工作区用平台 shell 启动命令 |
| `/experiment/stop` | POST `{cwd, id}` | 对存活运行发终止信号；非存活返回错误 |
| `/experiment/log` | GET `?cwd&id&stream&offset` | 有界日志尾部（每次最多 256 KiB），含 `offset`/`size`/`live` |
| `/experiment/artifacts` | GET `?cwd&id` | 递归列出 `artifacts/`（深度 ≤4，上限 200 项） |
| `/experiment/artifact` | GET `?cwd&id&path` | 返回单个产物字节，按扩展名给 MIME |

所有请求的 `cwd` 与其它面板一样经 `workspaceCwdResolver` 解析。

## 行为要点

- **状态不撒谎**：宿主重启后，磁盘上的记录仍是 `running`，而 runner 里已无该子进程；`list` 与 `log` 都带 `live`，面板据此把这类运行显示为「未知（宿主已重启）」，不当成已完成。
- **按进程组终止**：POSIX 上子进程以 `detached` 启动成独立进程组，停止时 `process.kill(-pid)`；Windows 走 `taskkill /pid <pid> /T /F`。只杀 shell 会留下孤儿命令。
- **原子记录**：`run.json` 先写 `.tmp` 再 `rename`，并发 `list` 不会读到半个文件。不可解析或字段不合规的记录在列举时被跳过，不让一个坏文件打断整个列表。
- **产物边界**：读取只接受 `<run>/artifacts/` 下的相对路径，拒绝 `..`、绝对路径与反斜杠；单文件上限 20 MiB；遍历深度 ≤4、条目 ≤200。
- **快照与配额**：日志按尾部读取而非全量推送；运行列表上限 100 条。

## 安全边界

- `start` 在工作区用平台 shell 执行用户输入的命令，权限与终端面板一致；这是有意的能力，不是沙箱绕过。
- `run.json` 的 `status` 只由 runner 在子进程 `close` 时写入，客户端不可改写。
- 通过 `DSH_EXPERIMENT_DIR` 暴露运行目录，避免命令硬编码路径。

## 验证

- `tests/experiment-service.host.spec.ts`：真实 shell 运行（成功 / 非零退出 / 停止 / 释放）、日志尾部、产物遍历、大小上限、路径越界、空工作区。
- `tests/experiment-routes.host.spec.ts`：六条路由的成功与失败分支、缺字段、非法 offset、越界产物、ENOTDIR、深度与条数上限、未知路由、无 URL/方法。
- `tests/experiment-panel.client.spec.tsx`：列表/选择/启动/停止、日志流切换、状态徽标、未知状态、轮询、空态与失败提示。
- `tests/paper-workbench-panel.client.spec.tsx`：三阶段切换、阅读器打开与否两种结果、实验段与写作段挂载。
- `src/experiment-service.ts`、`ExperimentPanel.tsx`、`experiment-client.ts` 逐文件 100%（语句/分支/函数/行）。整包覆盖率中 `GitPanel.tsx`、`ExcalidrawPanel.tsx` 的既有分支缺口在主干 HEAD 上同样存在。

## 已知限制

- 运行属进程内，宿主重启后无法续接或取得退出码。
- 无实验台账曲线，没有 TensorBoard / wandb 嵌入；曲线需先定指标文件约定。
- 产物只在 `artifacts/` 下、且只在面板预览；写入工作区其它位置的图片要靠 LaTeX 的 `supplyWorkspaceGraphics` 补齐，而不是实验面板。

## 关联页面

- [论文阅读器](ui-paper-reader.md)：阅读段的实现与模型路由。
- [LaTeX 面板](latex-panel.md)：写作段的编译链路与工作区图片补齐。
- [fork Web 面板](fork-web-panels.md)：同一包的 Git/画布/SSH 标签页与去重历史。
- [论文工作台定位规格](../specs/paper-workbench-positioning.md)
- [论文工作台的壳位置与实验段范围](../decisions/2026-12-10-paper-workbench-scope.md)
