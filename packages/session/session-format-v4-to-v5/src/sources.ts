/** Released V4 plugin-source conversion and declared message traversal. */

import type { SessionFormatEvent, SessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import { mapReleasedEventMessages } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Visit only messages carried by first-party V4 event payloads.
 * @param event - source or target logical event.
 * @param transform - message transform preserving unchanged identity.
 * @returns the event sharing all untouched payloads.
 */
export function mapEventMessages(
  event: SessionFormatEvent,
  transform: (message: SessionFormatJsonObject) => SessionFormatJsonObject,
): SessionFormatEvent {
  return mapReleasedEventMessages(event, transform, releasedV5Generation)
}

export { rewritePluginSource, rewriteReleasedMessageSource as rewriteV4MessageSource } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
