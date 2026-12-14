/**
 * Guarded protocol-connection primitives two out-of-process backends compose:
 * unknown-to-Error normalization, one-shot task validation, abort racing, and
 * the fatal-stream state a wire driver races its waits against.
 * @module @deepseek-ai/dsh-subagent/wire-support
 */

import type { Readable, Writable } from 'node:stream'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'

/**
 * Normalize an unknown thrown value to an Error (the catch binding is `unknown`).
 * @param value - the thrown value from an untyped rejection surface.
 * @returns the thrown Error, or the value's text as an Error otherwise.
 */
export function toError(value: unknown): Error {
  // The rejecting surfaces (wire clients, spawn failures) only throw
  // `Error`s; the `String(value)` arm is a defensive fallback for a non-Error
  // throw the typed surfaces cannot produce.
  /* v8 ignore next */
  return value instanceof Error ? value : /* plain-error: 子代理线协议失败按消息上报 */ new Error(String(value))
}

/**
 * Validate and preserve the one-shot task before it crosses the process boundary.
 * @param prefix - the consuming plugin's diagnostic prefix (e.g. `subagent-acp`).
 * @param prompt - task content accepted from the shared subagent service.
 * @returns the exact text blocks, at least one of which carries content.
 * @throws {Error} when the task is not entirely non-blank text.
 */
export function assertTaskText(prefix: string, prompt: readonly ContentBlock[]): string[] {
  if (prompt.length === 0) {
    throw /* plain-error: 子代理线协议失败按消息上报 */ new Error(`${prefix}: the one-shot task must contain only text blocks`)
  }
  const texts: string[] = []
  for (const block of prompt) {
    if (block.type !== 'text') {
      throw /* plain-error: 子代理线协议失败按消息上报 */ new Error(`${prefix}: the one-shot task must contain only text blocks`)
    }
    texts.push(block.text)
  }
  if (texts.every(text => text.trim().length === 0)) {
    throw /* plain-error: 子代理线协议失败按消息上报 */ new Error(`${prefix}: the one-shot task must not be empty`)
  }
  return texts
}

/**
 * Race one protocol wait against cancellation. An already-aborted signal rejects
 * without adopting the pending operation's settlement, and a later abort rejects
 * the wait while the operation itself keeps running.
 * @param pending - the protocol operation being awaited.
 * @param signal - cancellation for this wait.
 * @param abortError - the provider's abort failure for this signal.
 * @returns the pending value, or the abort rejection.
 */
export async function raceAbort<T>(
  pending: Promise<T>,
  signal: AbortSignal,
  abortError: (signal: AbortSignal) => Error,
): Promise<T> {
  if (signal.aborted) {
    // The orphaned operation is observed without handling; its settlement is
    // not guaranteed within this call's lifetime.
    /* v8 ignore next -- pending settlement is caller-dependent */
    void pending.catch(() => {})
    throw abortError(signal)
  }
  let rejectAbort!: (error: Error) => void
  const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject })
  const onAbort = (): void => { rejectAbort(abortError(signal)) }
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    return await Promise.race([pending, aborted])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

/** Fatal state owned by the stdio streams of one protocol connection. */
export interface FatalStreams {
  /** Rejection raced against every guarded protocol wait. */
  readonly failure: Promise<never>
  /** Fail the connection from a provider-observed protocol error. */
  fail(error: Error): void
  /**
   * Stop failing the connection when its input stream ends. The error listeners
   * stay attached for the life of the streams, so a late EPIPE or read failure
   * never becomes an unhandled `EventEmitter` error after closure.
   */
  detachEnd(): void
}

/**
 * Watch one protocol connection's stdio for failure: a stream error fails every
 * pending wait, and so does the input stream ending. The rejection is observed
 * from construction, so a failure that arrives after the current guarded
 * operation settled is never an unhandled rejection.
 * @param input - the child's readable protocol stream.
 * @param output - the writable side of the same connection.
 * @param inputEnded - provider failure for a protocol stream that closed early.
 * @returns the connection's fatal state.
 */
export function watchFatalStreams(
  input: Readable,
  output: Writable,
  inputEnded: () => Error,
): FatalStreams {
  const rejection = Promise.withResolvers<never>()
  const fail = (error: Error): void => { rejection.reject(error) }
  // Fatal protocol state can arrive after the current guarded operation has
  // already settled. Keep the shared rejection observed without inserting
  // another promise-adoption hop into active races.
  void rejection.promise.catch(() => {})
  const onInputError = (error: Error): void => { fail(error) }
  const onOutputError = (error: Error): void => { fail(error) }
  const onInputEnd = (): void => { fail(inputEnded()) }
  input.on('error', onInputError)
  input.on('end', onInputEnd)
  output.on('error', onOutputError)
  return {
    failure: rejection.promise,
    fail,
    detachEnd(): void {
      input.off('end', onInputEnd)
    },
  }
}
