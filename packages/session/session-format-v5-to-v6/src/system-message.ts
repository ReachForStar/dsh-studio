/** Native system-message field admission for V6 rows. */

import { assertReleasedSystemMessageFields } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate native system-message attachment fields.
 * @param row - parsed row whose system-message payloads are checked.
 */
export function assertV6SystemMessageFields(row: unknown): void {
  assertReleasedSystemMessageFields(row, releasedV6Generation)
}
