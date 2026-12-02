/** Native V5 fork-result identity and not-started error validation. */

import { assertReleasedForkResult } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Validate fork-generated not-started results without changing their identity or text.
 * Append results carry their own sequence; replacement results retain an earlier identity.
 * @param row - logical event or physical event row.
 */
export function assertV5ForkResult(row: unknown): void {
  assertReleasedForkResult(row, releasedV5Generation)
}
