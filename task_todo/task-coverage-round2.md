# 覆盖率豁免收敛：第二轮（2026-11-24，游标 18 → ?）

口径：宿主资源只做人工验证，门禁补可移植用例。每批达标后删除对应豁免行并提交。

- [x] 里程碑：`client/ui-a2a-status/src/client/index.ts` 达标并删豁免（原 0 覆盖，新增浏览器入口用例）
- [x] 里程碑：`client/ui-reference/src/client/index.ts` 达标并删豁免
- [x] 里程碑：`xingchen/xingchen/src/index.ts` 剩余分支达标并删豁免（15 → 14）
- [ ] 里程碑：远端 SSH/SFTP 4 个文件（`fs-sftp`、`ssh-local`、`subprocess-sftp`、`ssh-remotes`）达标并删豁免
- [ ] 里程碑：`experimental/computer-use-cua-driver-mcp/src/{index,installer}.ts` 达标并删豁免
- [ ] 里程碑：`client/ui-plugin-manager/src/client/CuaDriverInstall.tsx` 达标并删豁免
- [ ] 里程碑：`core/agent-loop/src/index.ts` 死分支删除或补真实 peer 用例
- [ ] 里程碑：`core/pi-agent-loop` 6 个文件达标并删豁免
- [ ] 里程碑：`test:coverage` 全绿且豁免清单为零
- [ ] 里程碑：wiki 回写（`queries/fork-gate-debt.md`、`log.md`）并检查相对链接
- [ ] 提交并推送