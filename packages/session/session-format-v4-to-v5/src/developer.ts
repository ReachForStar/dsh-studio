/** Native V5 developer-message and deferred-tool-schema validation. */

import { assertReleasedDeveloperData } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Validate native V5 developer messages, tool-change blocks, and deferred tool schemas.
 * Additional developer JSON fields are preserved. Malformed legacy message
 * slots remain available to recoverable decoding.
 * @param event - logical event, or the physical row read before source-event range decoding.
 */
export function assertV5DeveloperData(event: Record<string, unknown>): void {
  assertReleasedDeveloperData(event, releasedV5Generation)
}
