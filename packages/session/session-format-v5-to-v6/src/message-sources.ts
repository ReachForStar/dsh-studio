/** Native source admission preserves unknown attribution and refuses retired plugin wrappers. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertReleasedMessageSources, assertReleasedSourceRowAdmission } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate producer attribution in every declared durable message slot.
 * @param event - complete native V6 event before Session adoption.
 */
export function assertV6MessageSources(event: SessionFormatEvent): void {
  assertReleasedMessageSources(event, releasedV6Generation)
}

/**
 * Refuse retired source syntax even after a malformed recoverable row; leave incomplete messages to decoding.
 * @param row - parsed row whose incomplete values have not been classified by the scanner.
 */
export function assertV6SourceRowAdmission(row: unknown): void {
  assertReleasedSourceRowAdmission(row, releasedV6Generation)
}
