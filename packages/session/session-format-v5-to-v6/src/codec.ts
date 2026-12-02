/** V6 framing that reuses the released V5 physical rows and adds V6 admission. */

import { SessionFormatError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatCodec, SessionFormatCurrentEncoder, SessionFormatEvent, SessionFormatHeader } from '@deepseek-ai/dsh-session-format'
import { releasedV5SessionFormatCodec } from '@deepseek-ai/dsh-session-format-v4-to-v5'
import { assertV6DeveloperData } from './developer.ts'
import { assertV6ForkResult } from './fork-result.ts'
import { assertV6SourceRowAdmission } from './message-sources.ts'
import { assertV6RetiredSyntax } from './retired-syntax.ts'
import { assertV6SystemMessageFields } from './system-message.ts'
import { assertV6ToolResultMessage } from './tool-role.ts'
import { assertReleasedV6Header } from './validation.ts'

/** Present a V6 physical header to the released V5 codec, which owns the row framing. */
function physicalV5(value: unknown): SessionFormatHeader {
  if (!isSessionFormatJsonObject(value) || value['version'] !== 6) {
    throw new SessionFormatError('expected format v6 physical header')
  }
  return { ...value, version: 5 } as SessionFormatHeader
}

/**
 * V6 physical encoder and decoder: the released V5 framing with V6 admission.
 *
 * The generation changed no framing, so the V5 codec decodes and encodes every
 * row; V6 adds the admission its widened declarations require.
 */
export const releasedV6SessionFormatCodec = Object.freeze({
  version: 6,
  decodeHeader(value: unknown) {
    return { ...releasedV5SessionFormatCodec.decodeHeader(physicalV5(value)), version: 6 }
  },
  createDecoder(value, recovery) {
    const decoder = releasedV5SessionFormatCodec.createDecoder(physicalV5(value), recovery)
    return {
      ...decoder,
      header: { ...decoder.header, version: 6 },
      decodeRow(row, context) {
        assertV6RowAdmission(row)
        decoder.decodeRow(row, context)
      },
    }
  },
  encodeHeader(header, inheritedEventCount) {
    assertReleasedV6Header(header)
    return { ...releasedV5SessionFormatCodec.encodeHeader({ ...header, version: 5 }, inheritedEventCount), version: 6 }
  },
  encodeEvent(event: SessionFormatEvent) {
    assertV6RowAdmission(event)
    return releasedV5SessionFormatCodec.encodeEvent(event)
  },
} satisfies SessionFormatCodec & SessionFormatCurrentEncoder)

/**
 * Apply native V6 admission before a scanner discards a recoverable suffix.
 * Ignorable developer payloads require reader vocabulary; physical decoding defers them.
 * @param row - parsed physical row before framing and source-event range decoding.
 * @param knownEventTypes - installed event types, supplied by native readers before tail recovery.
 */
export function assertV6RowAdmission(row: unknown, knownEventTypes?: ReadonlySet<string>): void {
  if (isSessionFormatJsonObject(row)) {
    if (row['type'] === 'developer/message' && row['ignorable'] === true
      && knownEventTypes?.has('developer/message') !== true) return
    assertV6DeveloperData(row as unknown as SessionFormatEvent)
  }
  assertV6SourceRowAdmission(row)
  assertV6RetiredSyntax(row)
  assertV6SystemMessageFields(row)
  if (!isSessionFormatJsonObject(row) || row['type'] !== 'tool/result') return
  const event = row as unknown as SessionFormatEvent
  assertV6ToolResultMessage(event)
  assertV6ForkResult(event)
}
