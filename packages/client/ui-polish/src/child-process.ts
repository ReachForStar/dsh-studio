/**
 * Bounded child-process collection shared by the git and LaTeX host routes:
 * one kill deadline, per-stream byte caps, and one settled promise, so a
 * spawned command cannot leak its child or resolve and reject at once.
 */

import type { ChildProcessByStdio } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'

/** Deadline, caps, and the messages their kills report. */
export interface BoundedOutputOptions {
  /** Kill deadline in milliseconds. */
  readonly timeoutMs: number
  /** Per-stream byte cap; the child is killed when either stream exceeds it. */
  readonly maxBuffer: number
  /** Message for the deadline kill. */
  readonly timeoutMessage: (timeoutMs: number) => string
  /** Message for a stream that exceeded the cap. */
  readonly overflowMessage: (maxBuffer: number) => string
}

/**
 * Await a spawned child while collecting its output under the given limits.
 * @param child - the spawned child, with piped stdout and stderr.
 * @param options - deadline, caps, and the messages their kills report.
 * @returns the collected stdout, stderr, and the exit code (-1 when the child was killed without one).
 * @throws on spawn failure, the deadline, or a stream over its cap.
 */
export function awaitChildOutput(
  child: ChildProcessByStdio<Writable | null, Readable, Readable>,
  options: BoundedOutputOptions,
): Promise<{ stdout: string; stderr: string; code: number }> {
  const { timeoutMs, maxBuffer, timeoutMessage, overflowMessage } = options
  return new Promise((resolveRun, rejectRun) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const fail = (error: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rejectRun(error)
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      fail(/* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(timeoutMessage(timeoutMs)))
    }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
      if (stdout.length > maxBuffer) {
        child.kill('SIGKILL')
        fail(/* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(overflowMessage(maxBuffer)))
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
      if (stderr.length > maxBuffer) {
        child.kill('SIGKILL')
        fail(/* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(overflowMessage(maxBuffer)))
      }
    })
    child.on('error', (error) => { fail(error) })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolveRun({ stdout, stderr, code: code ?? -1 })
    })
  })
}
