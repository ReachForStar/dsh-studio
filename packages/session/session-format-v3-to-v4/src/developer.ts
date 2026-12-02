/** Native developer-message and deferred-tool-schema validation. */

import { SessionFormatError, isSessionFormatJsonObject, sessionFormatCount } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatJsonObject, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'

function assertToolChange(block: unknown, developer: boolean, format: string): void {
  if (!isSessionFormatJsonObject(block) || (block['type'] !== 'tool-addition' && block['type'] !== 'tool-removal')) return
  if (!developer) throw new SessionFormatError(`${format} ${block['type']} requires developer role`)
  if (typeof block['toolName'] !== 'string' || block['toolName'].length === 0) {
    throw new SessionFormatError(`${format} ${block['type']} requires a nonempty toolName`)
  }
  if (block['type'] === 'tool-addition' && Object.hasOwn(block, 'tool')) {
    throw new SessionFormatError(`${format} tool-addition must omit inline tool definitions`)
  }
}

function assertContent(value: SessionFormatJsonValue | undefined, format: string, developer = false): void {
  if (Array.isArray(value)) value.forEach((block) => { assertToolChange(block, developer, format) })
}

function assertDeveloperMessage(message: SessionFormatJsonObject, format: string): void {
  assertContent(message['content'], format, true)
  const source = message['source']
  if (typeof message['id'] !== 'string' || message['id'].length === 0
    || !Array.isArray(message['content']) || !isSessionFormatJsonObject(source)
    || typeof source['kind'] !== 'string' || source['kind'].length === 0 || source['kind'] === 'plugin') {
    throw new SessionFormatError(`${format} developer message requires id, role, content, and a producer-owned source`)
  }
}

/** Ordinary-message corruption belongs to the decoder; recognized target-only values are refused here. */
function assertOrdinaryMessage(value: SessionFormatJsonValue | undefined, format: string): void {
  if (!isSessionFormatJsonObject(value)) return
  if (value['role'] === 'developer') {
    throw new SessionFormatError(`${format} developer/message and developer role must occur together`)
  }
  assertContent(value['content'], format)
}

/**
 * Validate native developer messages, tool-change blocks, and deferred tool schemas.
 * Additional developer JSON fields are preserved. Malformed legacy message
 * slots remain available to recoverable decoding.
 * @param event - logical event or physical row before source-event range decoding.
 * @param generation - generation whose diagnostics label and admission rules apply.
 */
export function assertReleasedDeveloperData(event: SessionFormatEvent, generation: ReleasedGeneration): void {
  const format = `format v${generation.targetVersion}`
  const data = event.data
  if (!isSessionFormatJsonObject(data)) {
    if (event.type === 'developer/message') throw new SessionFormatError(`${format} developer/message data must be an object`)
    return
  }
  if (event.type === 'developer/message') {
    const message = data['message']
    if (!isSessionFormatJsonObject(message) || message['role'] !== 'developer') {
      throw new SessionFormatError(`${format} developer/message requires turn, step, and a developer message`)
    }
    for (const field of ['turn', 'step']) {
      if (sessionFormatCount(data[field], `developer/message ${field}`) === 0) {
        throw new SessionFormatError(`developer/message ${field} must be positive`)
      }
    }
    assertDeveloperMessage(message, format)
    const content = message['content'] as SessionFormatJsonValue[]
    const hasAdditions = content.some(block => isSessionFormatJsonObject(block) && block['type'] === 'tool-addition')
    if (hasAdditions) {
      sessionFormatCount(data['headerSeq'], 'developer/message headerSeq')
    } else if (Object.hasOwn(data, 'headerSeq')) {
      throw new SessionFormatError(`${format} developer/message must omit headerSeq without tool additions`)
    }
  } else {
    switch (event.type) {
      case 'user/message':
        assertOrdinaryMessage(data, format)
        break
      case 'system/message':
      case 'assistant/message':
      case 'tool/result':
        assertOrdinaryMessage(data['message'], format)
        break
      case 'agent/inbox/spliced':
      case 'session/title-llm-request': {
        const messages = data[event.type === 'agent/inbox/spliced' ? 'inserted' : 'messages']
        if (Array.isArray(messages)) {
          messages.forEach((message: SessionFormatJsonValue) => { assertOrdinaryMessage(message, format) })
        }
        break
      }
    }
  }
  if (event.type === 'compaction/summary') {
    assertContent(data['summary'], format)
    assertContent(data['rawOutput'], format)
  }
  if ((event.type === 'assistant/message' || event.type === 'assistant/attempt') && Array.isArray(data['stream'])) {
    for (const entry of data['stream']) {
      if (!isSessionFormatJsonObject(entry) || entry['type'] !== 'chunk') continue
      const chunk = entry['chunk']
      if (!isSessionFormatJsonObject(chunk)) continue
      if (chunk['type'] === 'block-end') assertToolChange(chunk['block'], false, format)
      if (chunk['type'] === 'block-start' && (chunk['blockType'] === 'tool-addition' || chunk['blockType'] === 'tool-removal')) {
        throw new SessionFormatError(`${format} tool-change blocks require developer role`)
      }
    }
  }
  if (event.type === 'request/header' && isSessionFormatJsonObject(data['header'])) {
    const header = data['header']
    const tools = header['tools']
    if (Array.isArray(tools)) {
      for (const tool of tools) {
        if (!isSessionFormatJsonObject(tool) || !Object.hasOwn(tool, 'deferLoading')) continue
        if (tool['deferLoading'] !== true) throw new SessionFormatError(`${format} tool deferLoading must be true when present`)
      }
    }
  }
}

/**
 * Validate native V4 developer messages, tool-change blocks, and deferred tool schemas.
 * @param event - logical event or physical row before source-event range decoding.
 */
export function assertV4DeveloperData(event: SessionFormatEvent): void {
  assertReleasedDeveloperData(event, releasedV4Generation)
}
