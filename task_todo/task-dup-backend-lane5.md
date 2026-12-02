# lane5 续作：后端与传输族 jscpd 克隆块清零

起点：本 worktree `pnpm run duplication` 76 块（本轮实测；整库基线 87）。前一轮子智能体超时退出，
留下 host compiler 类型错误（`subprocess-ssh` / `subprocess-sftp` 向 `SubprocessRuntime` 基类收敛未完成）
与 7 个未处理的克隆块。收尾：整库 69 块，本路名下 0 块。

## 逐块单元

- [x] T0 类型归零：`lifetime` 归基类、`assertSpawnAllowed(spec)` / `allocateTerminal(spec, create)` 签名对齐、进程集合回落到各 provider 的 `Set<RemoteProcess>`
- [x] 块1 `a2a/a2a/src/client.ts` 199-206 ↔ 349-356：抽出 `streamBody(response, method)`
- [x] 块2 `a2a/a2a/src/client.ts` 220-226 ↔ 365-371：抽出 `ssePayloads(body)` 异步生成器
- [x] 块3 `api/workspace-files/src/index.ts` 350-358 ↔ 390-398：抽出 `prepareWrite`
- [x] 块4 `api/workspace-files/src/index.ts` 685-693 ↔ 709-717：抽出 `statRegularFile`
- [x] 块5 `remote/subprocess-sftp` 382-397 ↔ `ssh/subprocess-ssh` 277-286：机制已归基类，剩余委托形状登记债务（jscpd 标记 + 技术事实注释）
- [x] 块6 `experimental/computer-use-cua-driver-mcp` 24-35 ↔ `host/ssh-remotes` 39-50：两包都不依赖 Host 连接桥，各自声明，登记债务
- [x] 块7 `scripts/release/families.spec.ts` 233-241 ↔ 253-261：抽出 `mixedVersionWorkspace` 夹具（路径在 `scripts/release/`，只改测试夹具，不碰门禁逻辑）

## 里程碑

- [x] 里程碑：`pnpm run build:artifacts` + `pnpm run typecheck` 通过，无新增 `as unknown`/`@ts-ignore`
- [x] 里程碑：`pnpm run duplication` 本路名下 7 块消失或登记，整库 76 → 69
- [x] 里程碑：受影响包 `vitest run` 通过（例外：`subagent-pi/tests/real-product.spec.ts` 的 okhsl 失败在未改动 HEAD 上复现，属既有环境问题）
- [x] 里程碑：`pnpm run lint` 为 0 error；`pnpm run test:docs` 21 门全过
- [x] 里程碑：三次提交落在 `refactor/dup-backend`（无 push、无 rebase）

## 遗留

- `SubprocessRuntime.spawnTerminal` 仍是抽象方法：把它改成具体方法并让三个生产实现与各测试替身实现新钩子，是后续独立改动。
