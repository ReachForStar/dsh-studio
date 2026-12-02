/** Native V6 developer-message and deferred-tool-schema validation. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertReleasedDeveloperData } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate native V6 developer messages, tool-change blocks, and deferred tool schemas.
 * Additional developer JSON fields are preserved. Malformed legacy message
 * slots remain available to recoverable decoding.
 * @param event - logical event or physical row before source-event range decoding.
 */
export function assertV6DeveloperData(event: SessionFormatEvent): void {
  assertReleasedDeveloperData(event, releasedV6Generation)
}
