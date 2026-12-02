/** Native system-message fields checked before physical recovery can discard a row. */

import { SessionFormatError, isSessionFormatJsonObject, sessionFormatCount } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'

function record(value: unknown, subject: string, format: string): Readonly<Record<string, unknown>> {
  if (!isSessionFormatJsonObject(value)) throw new SessionFormatError(`${format} ${subject} requires an object`)
  return value
}

function string(value: unknown, subject: string, format: string, nonempty = false): void {
  if (typeof value !== 'string' || nonempty && value.length === 0) throw new SessionFormatError(`${format} ${subject} requires a string${nonempty ? ' with content' : ''}`)
}

function positive(value: unknown, subject: string, format: string): void {
  if (sessionFormatCount(value, subject) === 0) throw new SessionFormatError(`${format} ${subject} must be positive`)
}

function image(value: unknown, format: string): void {
  const attachment = record(value, 'system image attachment', format)
  string(attachment['attachmentId'], 'system image attachmentId', format, true)
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(attachment['mediaType'] as string)) throw new SessionFormatError(`${format} system image requires a supported mediaType`)
  sessionFormatCount(attachment['bytes'], 'system image bytes')
  positive(attachment['width'], 'system image width', format)
  positive(attachment['height'], 'system image height', format)
  if (attachment['name'] !== undefined) string(attachment['name'], 'system image name', format)
  if (attachment['originalDimensions'] !== undefined) {
    const original = record(attachment['originalDimensions'], 'system image originalDimensions', format)
    positive(original['width'], 'system image original width', format)
    positive(original['height'], 'system image original height', format)
  }
}

/**
 * Validate system fields independently of historical message representations; preserve additional JSON fields.
 * @param row - complete logical event or parsed physical row before corruption recovery.
 * @param generation - generation whose diagnostics label applies.
 */
export function assertReleasedSystemMessageFields(row: unknown, generation: ReleasedGeneration): void {
  if (!isSessionFormatJsonObject(row) || row['type'] !== 'system/message') return
  const format = `format v${generation.targetVersion}`
  const data = record(row['data'], 'system/message data', format)
  positive(data['turn'], 'system/message turn', format)
  positive(data['step'], 'system/message step', format)
  const message = record(data['message'], 'system message', format)
  string(message['id'], 'system message id', format, true)
  if (message['role'] !== 'system') throw new SessionFormatError(`${format} system message requires system role`)
  const content = message['content']
  if (!Array.isArray(content)) throw new SessionFormatError(`${format} system message requires content array`)
  for (const value of content) {
    const block = record(value, 'system content block', format)
    string(block['type'], 'system content type', format, true)
    switch (block['type']) {
      case 'text': case 'reasoning': string(block['text'], 'system content text', format); break
      case 'tool-call':
        string(block['id'], 'system tool-call id', format, true)
        string(block['name'], 'system tool-call name', format, true)
        string(block['arguments'], 'system tool-call arguments', format)
        break
      case 'image': image(block['attachment'], format); break
      case 'tool-result': throw new SessionFormatError(`${format} system content rejects retired tool-result wrappers`)
      default:
        // ContentBlockMap is merge-extensible; only known block fields are interpreted here.
        break
    }
  }
}

/**
 * Validate native V4 system-message fields; preserve additional JSON fields.
 * @param row - complete logical event or parsed physical row before corruption recovery.
 */
export function assertV4SystemMessageFields(row: unknown): void {
  assertReleasedSystemMessageFields(row, releasedV4Generation)
}
