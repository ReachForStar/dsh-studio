/** V4 content tags and request-tool fields admitted before V5 interpretation. */

import type { SessionFormatEvent, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { migrateReleasedContentBlocks, migrateReleasedEventContent } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Convert declared V4 content tags while keeping arguments and extension data opaque.
 * @param value - released V4 content array.
 * @param subject - owning event and content location for diagnostics.
 * @returns content in the same order, sharing unchanged blocks and image references.
 */
export function migrateV4Content(value: SessionFormatJsonValue | undefined, subject: string): SessionFormatJsonValue[] {
  return migrateReleasedContentBlocks(value, subject, releasedV5Generation)
}

/**
 * Convert declared V4 extension content and stream tags after canonical result lifting.
 * @param event - source event after producer attribution conversion.
 * @returns the event with namespaced content tags, retaining all coordinates and other fields.
 */
export function migrateV4EventContent(event: SessionFormatEvent): SessionFormatEvent {
  return migrateReleasedEventContent(event, releasedV5Generation)
}
