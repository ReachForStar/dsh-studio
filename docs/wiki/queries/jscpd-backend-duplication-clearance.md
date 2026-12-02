---
title: 后端与传输族重复度清零（jscpd 87 → 69，2026-12-02）
type: query
tags: [duplication, jscpd, subprocess, ssh, a2a, workspace-files, gate]
created: 2026-12-02
updated: 2026-12-02
sources: []
status: active
---

# 后端与传输族重复度清零（jscpd 87 → 69，2026-12-02）

> 门禁本体与其余红项见[门禁红项清单](fork-gate-debt.md)；SSH/SFTP provider 的三角色与成员见[SSH/SFTP 能力接缝](../concepts/ssh-sftp-seam.md)，远端 provider 的语义见[远端工作区 provider](../entities/remote-workspace-providers.md)。

五路并行作业按克隆块清单分摊，`.jscpd.json` 保持 minTokens 60 / minLines 6 / mild 不变，也不排除任何文件。本页记录后端与传输这一路：基线 87 块，本路名下 18 块，收尾时整库 69 块。

## 类型收敛：SubprocessRuntime 基类

上一轮把 SSH/SFTP 两侧的「取消组合 + 在途终端分配 + 进程集合」上移到 `SubprocessRuntime` 时只落了一半，`host compiler` 全红：

| 报错 | 根因 | 修法 |
| --- | --- | --- |
| `Property 'lifetime' is private in type … but not in …'SubprocessRuntime'` | 两侧仍自带 `private readonly lifetime`，与基类的 protected 同名属性冲突 | `lifetime` 归基类，删两侧私有字段，`spawn` 里 `this.lifetime.signal` 直接用继承值 |
| `Expected 1 arguments, but got 2` / `Expected 2, but got 3` | 基类只有 `assertSpawnAllowed(spec)` 与 `allocateTerminal(spec, create)`，调用点仍按旧形态多传 `this.lifetime.signal` | 调用点改成 `assertSpawnAllowed(spec)`、`allocateTerminal(spec, (request, signal) => this.createTerminal(request, signal))` |
| `'closeStreams' does not exist on 'SubprocessHandle'` | 基类 `liveProcesses()` 返回 `SubprocessHandle`，ssh 处置时要 `RemoteProcess.closeStreams()` | 进程集合回落到各 provider 内的 `Set<RemoteProcess>`，基类不再提供 `trackProcess`/`liveProcesses` |

进程集合不上移是有依据的取舍：两侧 handle 的具体类型与清理方式不同——ssh 在退出后 `closeStreams()` 拆流，sftp 只等 `waitForExit()`，共有的只有取消组合与在途分配。

## 逐块处理

| 块 | 方式 |
| --- | --- |
| `a2a/a2a/src/client.ts` 199-206 ↔ 349-356 | 抽出模块内 `streamBody(response, method)`：HTTP 错误与「HTTP 200 下的 JSON-RPC 拒绝」两个分流共用，方法名参数化 |
| `a2a/a2a/src/client.ts` 220-226 ↔ 365-371 | 抽出模块内异步生成器 `ssePayloads(body)`：SSE 分帧与 `dataOf` 取载荷共用；截断判定仍留在 `SendStreamingMessage` 调用点，`SubscribeToTask` 仍只做转发 |
| `api/workspace-files/src/index.ts` 350-358 ↔ 390-398 | 抽出 `prepareWrite`（大小门、`locateWritable`、版本守卫） |
| `api/workspace-files/src/index.ts` 685-693 ↔ 709-717 | 抽出 `statRegularFile`（stat 后的常规文件复检） |
| `remote/subprocess-sftp` ↔ `ssh/subprocess-ssh` | 基类 `spawnTerminal` 承担取消组合、在途分配与对 `createTerminalSession` 钩子的调用；两份逐字相同的委托随之删除（2026-12-02 已清偿） |
| `computer-use-cua-driver-mcp` ↔ `host/ssh-remotes` | 登记债务：`ctx.connection` 的 fetch 注册面是各自包的鸭子类型声明 |
| `release/families.spec.ts` 233-241 ↔ 253-261 | 抽出 `mixedVersionWorkspace` 夹具 |

## 债务登记与清偿

- `cua-driver-mcp` 与 `ssh-remotes` 的 `connectionOf` + fetch 注册面接口：两包都不依赖 Host 的 `dsh-client-connection` 桥（`ctx.inject(['connection'], …)` 只取 `fetch.register` 一个成员），声明必须各自独立，抽公共模块等于新增跨包依赖。
- `subprocess-ssh` / `subprocess-sftp` 的 `override spawnTerminal`（2026-12-02 已清偿）：基类把 `spawnTerminal` 改成具体方法，承担 lifetime 与调用方 signal 的 pre-abort 检查、`AbortSignal.any` 组合、在途分配的登记与清理，再调用 `protected abstract createTerminalSession(spec, signal)`。命名选「会话」而非「终端」：钩子创建的是一次 PTY 分配加一个 provider 拥有的进程会话（句柄按会话停稳），而 `spawn*` 已归基类中受理与跟踪的成员。三个生产实现（`subprocess-local` 与两个远端 provider）与 13 个测试替身改实现该钩子，行为等价（抛出时机、信号组合、清理顺序不变）；两处 `jscpd:ignore` 与其注释删除，`duplication` 仍为 0 块。

## 环境限制

`subagent-pi/tests/real-product.spec.ts` 在本机失败：`@earendil-works/pi-coding-agent` 0.84.2 启动时在 `theme.js` 抛 `Variable reference not found: okhsl(295 50% 67%)`，随即被本包报为「Pi protocol stream closed」。用 `git stash` 在未改动的 HEAD 上复跑同样失败，属既有环境问题，不修、不跳过。

## 验证

`build:artifacts`、`typecheck`、`lint`、`duplication`（69 块）全过；受影响包 `vitest run` 通过（除上述 real-product 用例）。落地分三次提交：两面向基类收敛、流式与工作区文件抽取（含两处债务登记）、subprocess 委托的 jscpd 标记。
