/** Native V6 tool-result message admission. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertReleasedToolResultMessage } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate the flat tool-role message a V6 `tool/result` carries.
 * @param event - native V6 tool-result event.
 */
export function assertV6ToolResultMessage(event: SessionFormatEvent): void {
  assertReleasedToolResultMessage(event, releasedV6Generation)
}
