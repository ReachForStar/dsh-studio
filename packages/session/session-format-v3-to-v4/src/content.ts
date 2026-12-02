/** Content tags and request-tool fields admitted before the target generation interprets them. */

import { SessionFormatError, SessionFormatUnsupportedMigrationError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatJsonObject, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'
import { mapReleasedEventMessages } from './sources.ts'

function migrateBlock(
  value: SessionFormatJsonValue, subject: string, generation: ReleasedGeneration,
): SessionFormatJsonValue {
  if (!isSessionFormatJsonObject(value) || typeof value['type'] !== 'string') {
    throw new SessionFormatError(`${subject} requires content blocks with string type tags`)
  }
  const type = value['type']
  if (generation.sourceBlockTypes.has(type)) return value
  return { ...value, type: `plugin:${type}` }
}

/**
 * Convert declared content tags while keeping arguments and extension data opaque.
 * @param value - released content array.
 * @param subject - owning event and content location for diagnostics.
 * @param generation - generation whose declared tags survive and whose labels diagnostics carry.
 * @returns content in the same order, sharing unchanged blocks and image references.
 */
export function migrateReleasedContentBlocks(
  value: SessionFormatJsonValue | undefined, subject: string, generation: ReleasedGeneration,
): SessionFormatJsonValue[] {
  if (!Array.isArray(value)) throw new SessionFormatError(`${subject} content must be an array`)
  const blocks = value as readonly SessionFormatJsonValue[]
  const mapped = blocks.map((block, index) => migrateBlock(block, `${subject}[${index}]`, generation))
  return mapped.every((block, index) => block === value[index]) ? value as SessionFormatJsonValue[] : mapped
}

function migrateMessage(
  message: SessionFormatJsonObject, subject: string, generation: ReleasedGeneration,
): SessionFormatJsonObject {
  const content = migrateReleasedContentBlocks(message['content'], subject, generation)
  return content === message['content'] ? message : { ...message, content }
}

function migrateChunk(
  value: SessionFormatJsonValue | undefined, subject: string, generation: ReleasedGeneration,
): SessionFormatJsonValue | undefined {
  if (!isSessionFormatJsonObject(value)) return value
  if (value['type'] === 'block-end') {
    const block = migrateBlock(value['block'] as SessionFormatJsonValue, `${subject}.block`, generation)
    return block === value['block'] ? value : { ...value, block }
  }
  if (value['type'] !== 'block-start') return value
  const original = value['blockType']
  if (typeof original !== 'string') throw new SessionFormatError(`${subject} blockType must be a string`)
  const blockType = generation.sourceBlockTypes.has(original) ? original : `plugin:${original}`
  return blockType === original ? value : { ...value, blockType }
}

/**
 * Convert declared source extension content and stream tags after canonical result lifting.
 * @param event - source event after producer attribution conversion.
 * @param generation - generation whose declared tags survive and whose labels diagnostics carry.
 * @returns the event with namespaced content tags, retaining all coordinates and other fields.
 * @throws {SessionFormatUnsupportedMigrationError} A source tool definition carries a field only the target generation defines.
 */
export function migrateReleasedEventContent(
  event: SessionFormatEvent, generation: ReleasedGeneration,
): SessionFormatEvent {
  const subject = `format v${generation.sourceVersion} ${event.type} at seq ${event.seq}`
  let mapped = mapReleasedEventMessages(event, message => migrateMessage(message, subject, generation), generation)
  if (!isSessionFormatJsonObject(mapped.data)) return mapped
  let data = mapped.data
  const contentField = (key: string): void => {
    const content = migrateReleasedContentBlocks(data[key], `${subject}.${key}`, generation)
    if (content !== data[key]) data = { ...data, [key]: content }
  }
  if (event.type === 'compaction/summary') {
    contentField('summary')
    if (data['rawOutput'] !== undefined) contentField('rawOutput')
  } else if (event.type === 'tool/ptc-dispatch') contentField('content')
  else if (event.type === 'team/message/queued' && isSessionFormatJsonObject(data['message'])) {
    const message = migrateMessage(data['message'], subject, generation)
    if (message !== data['message']) data = { ...data, message }
  }
  if (generation.refusesDeferredToolSchema && event.type === 'request/header' && isSessionFormatJsonObject(data['header'])) {
    const tools = data['header']['tools']
    if (Array.isArray(tools)) {
      for (const [index, tool] of (tools as readonly SessionFormatJsonValue[]).entries()) {
        if (isSessionFormatJsonObject(tool) && Object.hasOwn(tool, 'deferLoading')) {
          throw new SessionFormatUnsupportedMigrationError(
            `${subject}.header.tools[${index}] contains deferLoading, which is only defined in V${generation.targetVersion}`,
          )
        }
      }
    }
  }
  if ((event.type === 'assistant/message' || event.type === 'assistant/attempt') && Array.isArray(data['stream'])) {
    const stream = data['stream'] as readonly SessionFormatJsonValue[]
    const converted = stream.map((entry, index) => {
      if (!isSessionFormatJsonObject(entry) || entry['type'] !== 'chunk') return entry
      const chunk = migrateChunk(entry['chunk'], `${subject}.stream[${index}]`, generation)
      return chunk === entry['chunk'] ? entry : { ...entry, chunk: chunk as SessionFormatJsonValue }
    })
    if (converted.some((entry, index) => entry !== stream[index])) data = { ...data, stream: converted }
  }
  if (data !== mapped.data) mapped = { ...mapped, data }
  return mapped
}

/**
 * Convert declared V3 content and stream tags before V4 interpretation.
 * @param value - released content array.
 * @param subject - owning event and content location for diagnostics.
 * @returns content in the same order with namespaced extension tags.
 */
export function migrateV3Content(value: SessionFormatJsonValue | undefined, subject: string): SessionFormatJsonValue[] {
  return migrateReleasedContentBlocks(value, subject, releasedV4Generation)
}

/**
 * Convert declared V3 extension content and stream tags after canonical result lifting.
 * @param event - source event after producer attribution conversion.
 * @returns the event with namespaced content tags, retaining all coordinates and other fields.
 * @throws {SessionFormatUnsupportedMigrationError} A V3 tool definition contains the V4-only deferLoading field.
 */
export function migrateV3EventContent(event: SessionFormatEvent): SessionFormatEvent {
  return migrateReleasedEventContent(event, releasedV4Generation)
}
