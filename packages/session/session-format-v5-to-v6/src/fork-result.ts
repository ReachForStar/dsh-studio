/** Native V6 fork-result validation. */

import { assertReleasedForkResult } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate the fork-result payload a V6 writer may attach to tool results.
 * @param row - logical event or physical event row.
 */
export function assertV6ForkResult(row: unknown): void {
  assertReleasedForkResult(row, releasedV6Generation)
}
