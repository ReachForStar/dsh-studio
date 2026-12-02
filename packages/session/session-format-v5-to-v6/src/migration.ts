/** V5→V6 promotion that keeps every released row unchanged and validates the target generation. */

import { defineSessionFormatMigration, SessionFormatError, SessionFormatUnsupportedMigrationError, isSessionFormatJsonObject } from '@deepseek-ai/dsh-session-format'
import type {
  SessionFormatEvent, SessionFormatEventRun, SessionFormatHeader, SessionFormatMigration, SessionFormatMigrationContext,
  SessionFormatMigrationStage, SessionFormatMigrationStageInput,
} from '@deepseek-ai/dsh-session-format'
import { assertReleasedV5Header } from '@deepseek-ai/dsh-session-format-v4-to-v5'
import { validateDeliveryAccepted } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { assertReleasedV6Header } from './validation.ts'
import { releasedV6Generation } from './generation.ts'

/**
 * Promote one V5 header to V6.
 *
 * The generation only widened declarations, so the header keeps every field and
 * changes its version literal. A V5 `origin: "subagent"` stays valid, and the
 * released V5 header validator already admits `side`.
 * @param header - untrusted V5 header candidate.
 * @returns the same header with the V6 version literal.
 */
export function sessionFormatV5ToV6Header(header: SessionFormatHeader): SessionFormatHeader {
  assertReleasedV5Header(header)
  return { ...header, version: 6 }
}

/**
 * Identity stage for a generation that removed nothing.
 *
 * Every V5 event remains a valid V6 event, so sequence coordinates, references,
 * and payloads carry over unchanged: the identity mapping keeps the target
 * sequence equal to the source sequence. Each event is copied, so a migration
 * run never shares mutable state with the decoder, and an event the released V5
 * writer could not have produced is refused.
 */
class ReleasedIdentityStage implements SessionFormatMigrationStage {
  readonly headerInheritedEventCount?: number
  private consumed = 0
  private cut: number | undefined

  constructor(private readonly input: SessionFormatMigrationStageInput) {
    if (!input.sourceHeader.isSeeded) this.headerInheritedEventCount = 0
    this.cut = input.sourceHeader.isSeeded ? undefined : 0
  }

  transformEvent(event: SessionFormatEvent, context: SessionFormatMigrationContext): void {
    if (event.seq !== this.consumed) throw new SessionFormatError('format v5 source events must be dense')
    if (!releasedV6Generation.vocabulary.has(event.type) && event['ignorable'] !== true) {
      throw new SessionFormatUnsupportedMigrationError(
        `format v5 contains unknown event type ${JSON.stringify(event.type)} at seq ${event.seq}`,
      )
    }
    // A released V5 writer validated delivery coordinates; keep that admission on the identity path.
    validateDeliveryAccepted(event, releasedV6Generation.sourceVersion)
    if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data) && event.data['inherited'] === true) {
      if (!this.input.sourceHeader.isSeeded) {
        throw new SessionFormatError('unseeded format v5 Session contains an inherited end-seed marker')
      }
      this.cut = event.seq
    }
    this.consumed += 1
    context.emitEvent({ ...event })
  }

  transformRun(run: SessionFormatEventRun, context: SessionFormatMigrationContext): void {
    for (const event of run.expand()) this.transformEvent(event, context)
  }

  finish(_context: SessionFormatMigrationContext): number {
    if (this.input.sourceInheritedEventCount !== undefined && this.cut !== this.input.sourceInheritedEventCount) {
      throw new SessionFormatError('format v5 inherited cut disagrees with its source marker')
    }
    if (this.cut === undefined) throw new SessionFormatError('format v5 inherited event count could not be determined')
    return this.cut
  }
}

/** Adjacent migration declaration for a generation that needs no external child evidence. */
export const sessionFormatV5ToV6 = defineSessionFormatMigration({
  name: '@deepseek-ai/dsh-session-format-v5-to-v6',
  fromVersion: 5,
  toVersion: 6,
  migrateHeader(header) {
    return sessionFormatV5ToV6Header(header)
  },
  createStage(input) {
    return new ReleasedIdentityStage(input)
  },
  validateTargetHeader: assertReleasedV6Header,
})

/**
 * Read one V5 artifact as V6 without rewriting its rows.
 * @returns the V5→V6 declaration; this generation binds no external evidence.
 */
export function createSessionFormatV5ToV6(): SessionFormatMigration {
  return sessionFormatV5ToV6
}
