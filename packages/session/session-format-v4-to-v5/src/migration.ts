/** Append historical child facts after converting V4 source events to V5. */

import { defineSessionFormatMigration, SessionFormatUnsupportedMigrationError } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatJsonValue, SessionFormatMigration } from '@deepseek-ai/dsh-session-format'
import { assertReleasedV4Header } from '@deepseek-ai/dsh-session-format-v3-to-v4'
import { ReleasedAdjacentStage } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'
import { assertReleasedV5Header } from './validation.ts'

/** Header-only migration declaration; body restoration requires explicit child evidence. */
export const sessionFormatV4ToV5 = defineSessionFormatMigration({
  name: '@deepseek-ai/dsh-session-format-v4-to-v5',
  fromVersion: 4,
  toVersion: 5,
  migrateHeader(header) {
    assertReleasedV4Header(header)
    return { ...header, version: 5 }
  },
  createStage() {
    throw new SessionFormatUnsupportedMigrationError('V4 catalog migration requires explicit historical child facts, including an empty array for a parent without children')
  },
  validateTargetHeader: assertReleasedV5Header,
})

/**
 * Bind one parent's historical child evidence to its V4→V5 migration.
 * @param children - complete child evidence retained unchanged for the lifetime of this declaration; an empty array declares no children.
 * @returns an adjacent migration that creates independent stages with the supplied evidence.
 */
export function createSessionFormatV4ToV5(children: readonly SessionFormatJsonValue[]): SessionFormatMigration {
  return defineSessionFormatMigration({
    ...sessionFormatV4ToV5,
    createStage: input => new ReleasedAdjacentStage(input, children, releasedV5Generation),
  })
}
