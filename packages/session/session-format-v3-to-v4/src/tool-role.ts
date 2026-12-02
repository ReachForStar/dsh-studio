/** First-class tool-role messages in the released representation. */

import { SessionFormatError, SessionFormatUnsupportedMigrationError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'

const WRAPPER_FIELDS = new Set(['type', 'toolCallId', 'content', 'isError'])
const MESSAGE_FIELDS = new Set(['id', 'role', 'source', 'content'])

/** Preserve unknown fields without merging their original message and result owners. */
function extensionFields(
  value: Record<string, SessionFormatJsonValue>, fields: ReadonlySet<string>, owner: 'message' | 'result',
): Record<string, SessionFormatJsonValue> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !fields.has(key))
    .map(([key, field]) => [`plugin:${owner}:${key}`, field]))
}

function resultContent(value: SessionFormatJsonValue | undefined, subject: string): SessionFormatJsonValue[] {
  if (!Array.isArray(value)) throw new SessionFormatError(`${subject} tool-result content must be an array`)
  if (value.some(block => isSessionFormatJsonObject(block) && block['type'] === 'tool-result')) {
    throw new SessionFormatUnsupportedMigrationError(
      `${subject} contains a nested tool-result unsupported by this converter`,
    )
  }
  return value as SessionFormatJsonValue[]
}

/**
 * Lift one released wrapper tool/result row into the first-class target message.
 * Validate the wrapper before dropping it so malformed historical content is
 * rejected instead of being silently truncated.
 * @param event - released wrapper tool/result event.
 * @param generation - generation whose source label appears in diagnostics.
 * @returns the same event with a first-class tool-role message.
 * @throws {SessionFormatError} when the wrapper, tool source, content, or error flag is malformed.
 * @throws {SessionFormatUnsupportedMigrationError} when the result contains another result.
 */
export function liftReleasedToolResult(event: SessionFormatEvent, generation: ReleasedGeneration): SessionFormatEvent {
  if (event.type !== 'tool/result' || !isSessionFormatJsonObject(event.data)) return event
  const subject = `format v${generation.sourceVersion} ${event.type} at seq ${event.seq}`
  const data = event.data
  const message = data['message']
  if (!isSessionFormatJsonObject(message) || message['role'] !== 'user') return event
  const source = message['source']
  const callId = isSessionFormatJsonObject(source) ? source['callId'] : undefined
  const content = message['content']
  const block = Array.isArray(content) && content.length === 1
    ? (content as readonly SessionFormatJsonValue[])[0]
    : undefined
  const wrapper = isSessionFormatJsonObject(block) ? block : undefined
  const id = message['id']
  if (typeof id !== 'string' || id.length === 0
    || !isSessionFormatJsonObject(source) || source['kind'] !== 'tool'
    || typeof callId !== 'string' || callId.length === 0
    || wrapper === undefined || wrapper['type'] !== 'tool-result'
    || wrapper['toolCallId'] !== callId) {
    throw new SessionFormatError(`${subject} requires exactly one tool-result wrapper matching its tool source`)
  }
  const isError = wrapper['isError']
  if (isError !== undefined && typeof isError !== 'boolean') {
    throw new SessionFormatError(`${subject} tool-result isError must be boolean`)
  }
  const targetMessage: Record<string, SessionFormatJsonValue> = {
    role: 'tool',
    source,
    toolCallId: callId,
    content: resultContent(wrapper['content'], subject),
    ...(isError === undefined ? {} : { isError }),
    id,
    ...extensionFields(message, MESSAGE_FIELDS, 'message'),
    ...extensionFields(wrapper, WRAPPER_FIELDS, 'result'),
  }
  return { ...event, data: { ...data, message: targetMessage } }
}

/**
 * Lift one released-V3 wrapper tool/result row into the first-class V4 message.
 * @param event - released wrapper tool/result event.
 * @returns the same event with a first-class tool-role message.
 * @throws {SessionFormatError} when the wrapper, tool source, content, or error flag is malformed.
 * @throws {SessionFormatUnsupportedMigrationError} when the result contains another result.
 */
export function liftToolResult(event: SessionFormatEvent): SessionFormatEvent {
  return liftReleasedToolResult(event, releasedV4Generation)
}

/**
 * Validate the native target first-class tool-role message of one tool/result row.
 * @param event - logical event, or the physical row read before source-event range decoding.
 * @param generation - generation whose target label appears in diagnostics.
 * @throws {SessionFormatError} when the row is not an exact first-class tool result.
 */
export function assertReleasedToolResultMessage(event: Record<string, unknown>, generation: ReleasedGeneration): void {
  if (event['type'] !== 'tool/result') return
  const subject = `format v${generation.targetVersion} tool/result at seq ${String(event['seq'])}`
  const data = event.data
  if (!isSessionFormatJsonObject(data)) throw new SessionFormatError(`${subject} data must be an object`)
  const message = data['message']
  if (!isSessionFormatJsonObject(message)) throw new SessionFormatError(`${subject} message must be an object`)
  const id = message['id']
  const role = message['role']
  const toolCallId = message['toolCallId']
  const source = message['source']
  const isError = message['isError']
  const content = message['content']
  const sourceCallId = isSessionFormatJsonObject(source) ? source['callId'] : undefined
  if (typeof id !== 'string' || id.length === 0) {
    throw new SessionFormatError(`${subject} requires a first-class message with a string id`)
  }
  if (role !== 'tool') throw new SessionFormatError(`${subject} requires a tool-role message`)
  if (typeof toolCallId !== 'string' || toolCallId.length === 0 || sourceCallId !== toolCallId) {
    throw new SessionFormatError(`${subject} requires toolCallId matching its tool source`)
  }
  if (!isSessionFormatJsonObject(source) || source['kind'] !== 'tool') {
    throw new SessionFormatError(`${subject} requires a tool source`)
  }
  if (!Array.isArray(content)) throw new SessionFormatError(`${subject} requires array content`)
  if (content.some(block => isSessionFormatJsonObject(block) && block['type'] === 'tool-result')) {
    throw new SessionFormatError(`${subject} content must not contain a released tool-result wrapper`)
  }
  if (isError !== undefined && typeof isError !== 'boolean') {
    throw new SessionFormatError(`${subject} isError must be boolean when present`)
  }
  if (data['error'] !== undefined && isError !== true) {
    throw new SessionFormatError(`${subject} carries error metadata for a non-error tool result`)
  }
}

/**
 * Validate the native V4 first-class tool-role message of one tool/result row.
 * @param event - canonical V4 event.
 * @throws {SessionFormatError} when the row is not an exact first-class tool result.
 */
export function assertV4ToolResultMessage(event: SessionFormatEvent): void {
  assertReleasedToolResultMessage(event, releasedV4Generation)
}
