/** Native V6 fork-result validation. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertReleasedForkResult } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate the fork-result payload a V6 writer may attach to tool results.
 * @param event - native V6 tool-result event.
 */
export function assertV6ForkResult(event: SessionFormatEvent): void {
  assertReleasedForkResult(event, releasedV6Generation)
}
