/** Retired native syntax remains a hard refusal even after a recoverable physical-row failure. */

import { assertReleasedRetiredSyntax } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Refuse retired headers, PTC tags, and tool-result blocks in interpreted content slots.
 * Tool arguments, replay state, schema parameters, and nested extension values remain opaque.
 * @param row - parsed physical row or complete native logical event.
 */
export function assertV5RetiredSyntax(row: unknown): void {
  assertReleasedRetiredSyntax(row, releasedV5Generation)
}
