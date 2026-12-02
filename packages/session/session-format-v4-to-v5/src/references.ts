/** Remap released V4 local event references after interrupted-turn insertion. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { remapReleasedReferences } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Remap first-party local references, retaining generation-qualified captures and numeric payloads.
 * @param event - first-party source event before envelope renumbering.
 * @param seq - target event position.
 * @param mapping - target positions of all earlier source events.
 * @returns the event with target coordinates; unchanged events retain their identity.
 */
export function remapV4References(event: SessionFormatEvent, seq: number, mapping: readonly number[]): SessionFormatEvent {
  return remapReleasedReferences(event, seq, mapping, releasedV5Generation)
}
