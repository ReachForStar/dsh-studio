/** First-class tool-role messages in the V5 representation. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertReleasedToolResultMessage, liftReleasedToolResult } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Lift one released-V4 wrapper tool/result row into the first-class V5 message.
 * Validate the wrapper before dropping it so malformed historical content is
 * rejected instead of being silently truncated.
 * @param event - released wrapper tool/result event.
 * @returns the same event with a first-class tool-role message.
 * @throws {SessionFormatError} when the wrapper, tool source, content, or error flag is malformed.
 * @throws {SessionFormatUnsupportedMigrationError} when the result contains another result.
 */
export function liftToolResult(event: SessionFormatEvent): SessionFormatEvent {
  return liftReleasedToolResult(event, releasedV5Generation)
}

/**
 * Validate the native V5 first-class tool-role message of one tool/result row.
 * @param event - canonical V5 event, or the physical row read before source-event range decoding.
 * @throws {SessionFormatError} when the row is not an exact first-class tool result.
 */
export function assertV5ToolResultMessage(event: Record<string, unknown>): void {
  assertReleasedToolResultMessage(event, releasedV5Generation)
}
