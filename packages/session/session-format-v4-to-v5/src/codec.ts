/** V5 framing with native tool-role admission and released physical rows. */

import { SessionFormatError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatCodec, SessionFormatCurrentEncoder, SessionFormatHeader, SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { releasedV2SessionFormatCodec } from '@deepseek-ai/dsh-session-format-v2-to-v3'
import { assertV5SourceRowAdmission } from './message-sources.ts'
import { assertV5RetiredSyntax } from './retired-syntax.ts'
import { assertV5SystemMessageFields } from './system-message.ts'
import { assertV5DeveloperData } from './developer.ts'
import { assertV5ForkResult } from './fork-result.ts'
import { assertV5ToolResultMessage } from './tool-role.ts'
import { assertReleasedV5Header } from './validation.ts'

function physicalV2(value: unknown): SessionFormatHeader {
  if (!isSessionFormatJsonObject(value) || value['version'] !== 5) throw new SessionFormatError('expected format v5 physical header')
  const { backend: _backend, ...v2Fields } = value
  return { ...v2Fields, version: 2 } as SessionFormatHeader
}

/** The V5-only optional `backend` field carried on the physical line, if any. */
function v5BackendField(value: unknown): { readonly backend?: SessionFormatHeader['backend'] } {
  if (!isSessionFormatJsonObject(value) || value['backend'] === undefined) return {}
  return { backend: value['backend'] as SessionFormatHeader['backend'] }
}

/**
 * V5 physical encoder and decoder retain the released row framing while
 * validating the native tool-role message directly.
 */
export const releasedV5SessionFormatCodec = Object.freeze({
  version: 5,
  decodeHeader(value: unknown) {
    return { ...releasedV2SessionFormatCodec.decodeHeader(physicalV2(value)), ...v5BackendField(value), version: 5 }
  },
  createDecoder(value, recovery) {
    const decoder = releasedV2SessionFormatCodec.createDecoder(physicalV2(value), recovery)
    return {
      ...decoder,
      header: { ...decoder.header, ...v5BackendField(value), version: 5 },
      decodeRow(row, context) {
        assertV5RowAdmission(row)
        decoder.decodeRow(row, {
          emitRun: context.emitRun.bind(context),
          emitEvent: context.emitEvent.bind(context),
        })
      },
    }
  },
  encodeHeader(header, inheritedEventCount) {
    assertReleasedV5Header(header)
    // The frozen V2 encoder refuses the V5-only `backend` field; it rides the V5 line beside the V2 keys,
    // as V3 already does. `decodeHeader` strips it back out for the V2 reader.
    const { backend, ...v2Fields } = header
    return {
      ...releasedV2SessionFormatCodec.encodeHeader({ ...v2Fields, version: 2 }, inheritedEventCount),
      ...backend === undefined ? {} : { backend },
      version: 5,
    }
  },
  encodeEvent(event: SessionFormatEvent) {
    if (event.type === 'developer/message' && event['ignorable'] === true) {
      assertV5DeveloperData(event)
      assertV5RetiredSyntax(event)
    }
    assertV5RowAdmission(event)
    return releasedV2SessionFormatCodec.encodeEvent(event)
  },
} satisfies SessionFormatCodec & SessionFormatCurrentEncoder)

/**
 * Apply native V5 admission before a scanner discards a recoverable suffix.
 * Ignorable developer payloads require reader vocabulary; physical decoding defers them.
 * @param row - parsed physical row before framing and source-event range decoding.
 * @param knownEventTypes - installed event types, supplied by native readers before tail recovery.
 */
export function assertV5RowAdmission(row: unknown, knownEventTypes?: ReadonlySet<string>): void {
  if (isSessionFormatJsonObject(row)) {
    if (row['type'] === 'developer/message' && row['ignorable'] === true
      && knownEventTypes?.has('developer/message') !== true) return
    assertV5DeveloperData(row)
  }
  assertV5SourceRowAdmission(row)
  assertV5RetiredSyntax(row)
  assertV5SystemMessageFields(row)
  if (!isSessionFormatJsonObject(row) || row['type'] !== 'tool/result') return
  assertV5ToolResultMessage(row)
  assertV5ForkResult(row)
}
