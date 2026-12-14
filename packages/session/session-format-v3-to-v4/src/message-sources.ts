/** Native source admission preserves unknown attribution and refuses retired plugin wrappers. */

import { SessionFormatError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'
import { mapReleasedEventMessages } from './sources.ts'

function source(message: Readonly<Record<string, unknown>>, generation: ReleasedGeneration): void {
  const value = message['source']
  if (!isSessionFormatJsonObject(value) || typeof value['kind'] !== 'string' || value['kind'].length === 0 || value['kind'] === 'plugin') {
    throw new SessionFormatError(`format v${generation.targetVersion} message requires a producer-owned source kind`)
  }
}

/**
 * Validate producer attribution in every declared durable message slot.
 * @param event - complete native target-generation event before Session adoption.
 * @param generation - generation whose interpreted message slots and diagnostics label apply.
 */
export function assertReleasedMessageSources(event: SessionFormatEvent, generation: ReleasedGeneration): void {
  mapReleasedEventMessages(event, (message) => {
    source(message, generation)
    return message
  }, generation)
}

/**
 * Validate producer attribution in every declared durable V4 message slot.
 * @param event - complete native V4 event before Session adoption.
 */
export function assertV4MessageSources(event: SessionFormatEvent): void {
  assertReleasedMessageSources(event, releasedV4Generation)
}

/**
 * Refuse retired source syntax even after a malformed recoverable row; leave incomplete messages to decoding.
 * @param row - parsed row whose incomplete values have not been classified by the scanner.
 * @param generation - generation whose interpreted message slots apply.
 */
export function assertReleasedSourceRowAdmission(row: unknown, generation: ReleasedGeneration): void {
  if (!isSessionFormatJsonObject(row) || !isSessionFormatJsonObject(row['data'])) return
  const data = row['data']
  const messages = ((): unknown => {
    const type = row['type']
    if (type === 'user/message') return [data]
    if (type === 'system/message' || type === 'assistant/message'
      || (generation.peerMessages && type === 'assistant/peer-message') || type === 'tool/result') return [data['message']]
    if (type === 'agent/inbox/spliced') return data['inserted']
    if (type === 'session/title-llm-request') return data['messages']
    return []
  })()
  if (!Array.isArray(messages)) return
  for (const message of messages) {
    if (!isSessionFormatJsonObject(message)) continue
    const value = message['source']
    if (isSessionFormatJsonObject(value) && value['kind'] === 'plugin') source(message, generation)
  }
}

/**
 * Refuse retired source syntax even after a malformed recoverable row; leave incomplete messages to decoding.
 * @param row - parsed row whose incomplete values have not been classified by the scanner.
 */
export function assertV4SourceRowAdmission(row: unknown): void {
  assertReleasedSourceRowAdmission(row, releasedV4Generation)
}
