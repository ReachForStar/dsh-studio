/** Native V6 tool-result message admission. */

import { assertReleasedToolResultMessage } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate the flat tool-role message a V6 `tool/result` carries.
 * @param event - native V6 tool-result event, or the physical row read before source-event range decoding.
 */
export function assertV6ToolResultMessage(event: Record<string, unknown>): void {
  assertReleasedToolResultMessage(event, releasedV6Generation)
}
