/** Native retired-syntax refusal shared by the V6 decoder and row admission. */

import { assertReleasedRetiredSyntax } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Refuse content and payload syntax the V6 generation retired.
 * @param row - parsed physical row or logical event under admission.
 */
export function assertV6RetiredSyntax(row: unknown): void {
  assertReleasedRetiredSyntax(row, releasedV6Generation)
}
