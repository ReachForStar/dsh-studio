---
title: 全量套件并发抖动（exec-host 复制取消与 PTC 取消用例）
type: query
tags: [testing, concurrency, flaky, exec-host, ptc-runtime]
created: 2026-12-13
updated: 2026-12-13
sources: []
status: active
---

# 全量套件并发抖动

## 问题

合并上游后的第一次全量 `pnpm run test` 有 3 项失败；其中两项在单独运行时通过，属于全量并发下的时序抖动：

- `packages/experimental/exec-host/tests/loader-composition.spec.ts`「removes an incomplete download without interrupting a warm RPC channel」。
- `packages/ptc-runtime/ptc-runtime-node/tests/runtime.spec.ts`「cancels a live program and closes its managed process with {"timeoutMs":null}」。

## 根因

两处都依赖 `expect.poll` 的默认 1 秒窗口等待异步产物，且都用会抛错的 `stat`/`readFile` 作为轮询体：

- exec-host 复制用例在目标文件尚未创建时 `stat` 抛 `ENOENT`，轮询体直接失败；并发负载下首块数据落地也可能超过 1 秒。
- PTC 用例等待子进程写出 `entered-loop`，冷启动加并发调度同样可能超过 1 秒。

## 解法

- exec-host：轮询体改为「文件不存在即 0 字节」，并显式给 30 秒上限；随后再断言小于总长度。
- PTC：轮询体把读取失败视为「尚未就绪」，显式 30 秒上限。

两处都只放宽等待上限与缺省值处理，未改动断言语义：仍然要求复制确实写入部分内容、取消后目标文件被删除、PTC 程序进入循环后取消返回 abort。

## 验证

- 两文件单独运行：124 项通过 / 2 跳过。
- 全量 `pnpm run test` 连续两次：3,542 个文件通过 / 24 跳过；74,271 项通过 / 1 既定期望失败 / 258 跳过 / **0 失败**。
- `pnpm run typecheck` 5/5、`pnpm run lint` 通过。

## 复发预防

- 轮询异步文件产物时，轮询体必须把「尚未出现」表达为可比较的值，而不是让 `stat`/`readFile` 抛错终止轮询。
- 全量并发下 1 秒的默认轮询窗口不足以覆盖子进程冷启动；涉及真实子进程的用例显式给上限。
