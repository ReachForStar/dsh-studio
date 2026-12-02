/** Native system-message fields checked before physical recovery can discard a row. */

import { assertReleasedSystemMessageFields } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Validate system fields independently of historical message representations; preserve additional JSON fields.
 * @param row - complete logical event or parsed physical row before corruption recovery.
 */
export function assertV5SystemMessageFields(row: unknown): void {
  assertReleasedSystemMessageFields(row, releasedV5Generation)
}
