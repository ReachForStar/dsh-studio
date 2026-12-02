/** Append historical child facts after converting released source events to the target generation. */

import { defineSessionFormatMigration, SessionFormatError, SessionFormatUnsupportedMigrationError, isSessionFormatJsonObject, sessionFormatCount } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatEventRun, SessionFormatJsonObject, SessionFormatJsonValue, SessionFormatMigration, SessionFormatMigrationContext, SessionFormatMigrationStage, SessionFormatMigrationStageInput } from '@deepseek-ai/dsh-session-format'
import { assertReleasedV3Header } from '@deepseek-ai/dsh-session-format-v2-to-v3'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'
import { mapReleasedEventMessages, rewriteReleasedMessageSource } from './sources.ts'
import { liftReleasedToolResult } from './tool-role.ts'
import { migrateReleasedEventContent } from './content.ts'
import { remapReleasedReferences } from './references.ts'
import { assertReleasedV4Header, validateDeliveryAccepted } from './validation.ts'
import { childCatalogSource, childCatalogSubject, releasedCatalogFact, releasedChildCatalogFact } from './facts.ts'

/** Header-only migration declaration; body restoration requires explicit child evidence. */
export const sessionFormatV3ToV4 = defineSessionFormatMigration({
  name: '@deepseek-ai/dsh-session-format-v3-to-v4',
  fromVersion: 3,
  toVersion: 4,
  migrateHeader(header) {
    assertReleasedV3Header(header)
    return { ...header, version: 4 }
  },
  createStage() {
    throw new SessionFormatUnsupportedMigrationError('V3 catalog migration requires explicit historical child facts, including an empty array for a parent without children')
  },
  validateTargetHeader: assertReleasedV4Header,
})

/**
 * Bind one parent's historical child evidence to its V3→V4 migration.
 * @param children - complete child evidence retained unchanged for the lifetime of this declaration; an empty array declares no children.
 * @returns an adjacent migration that creates independent stages with the supplied evidence.
 */
export function createSessionFormatV3ToV4(children: readonly SessionFormatJsonValue[]): SessionFormatMigration {
  return defineSessionFormatMigration({
    ...sessionFormatV3ToV4,
    createStage: input => new ReleasedAdjacentStage(input, children, releasedV4Generation),
  })
}

/**
 * Streaming stage shared by both adjacent edges: it rewrites released sources,
 * lifts historical wrappers, closes evidenced interrupted turns, and appends
 * missing child facts under the surrounding generation's rules.
 */
export class ReleasedAdjacentStage implements SessionFormatMigrationStage {
  readonly headerInheritedEventCount?: number
  private readonly candidates: readonly SessionFormatJsonObject[]
  private readonly catalogs: SessionFormatJsonValue[] = []
  private cut: number | undefined
  private sourceCut: number | undefined
  private readonly mapping: number[] = []
  private turn: number | undefined
  private stepOpen = false
  private nextTurnSpliced = false
  private nextSeq = 0
  private time: number
  private foreignDeliverySeq: number | undefined

  constructor(
    private readonly input: SessionFormatMigrationStageInput,
    children: readonly SessionFormatJsonValue[],
    private readonly generation: ReleasedGeneration,
  ) {
    this.candidates = children.map(childCatalogSource).sort((left, right) =>
      (left['childCreatedAt'] as number) - (right['childCreatedAt'] as number)
      || (left['childId'] === right['childId'] ? 0 : (left['childId'] as string) < (right['childId'] as string) ? -1 : 1))
    this.cut = input.sourceHeader.isSeeded ? undefined : 0
    this.sourceCut = this.cut
    if (!input.sourceHeader.isSeeded) this.headerInheritedEventCount = 0
    this.time = input.sourceHeader.createdAt
  }

  transformEvent(event: SessionFormatEvent, context: SessionFormatMigrationContext): void {
    const generation = this.generation
    const label = `V${generation.sourceVersion}`
    if (event.seq !== this.mapping.length) throw new SessionFormatError(`${label} source events must be dense`)
    const interrupted = this.observeRestart(event)
    if (interrupted !== undefined) {
      context.emitEvent({ type: 'turn/end', seq: this.nextSeq++, time: event.time,
        data: { turn: interrupted, reason: { kind: 'interrupted' } } })
    }
    const targetSeq = this.nextSeq++
    this.time = event.time
    if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data) && event.data['inherited'] === true) {
      if (!this.input.sourceHeader.isSeeded) throw new SessionFormatError(`unseeded format v${generation.sourceVersion} Session contains an inherited end-seed marker`)
      this.sourceCut = event.seq
      this.cut = targetSeq
      this.catalogs.length = 0
    } else if (event.type === 'subagent/catalog') {
      this.catalogs.push(event.data)
    }
    const deliveryId = validateDeliveryAccepted(event, generation.sourceVersion)
    if (event.type === 'session-log-deepseek/delivery-accepted') {
      if ((event.data as SessionFormatJsonObject)['sessionFormatVersion'] === generation.targetVersion) {
        throw new SessionFormatUnsupportedMigrationError(`format v${generation.sourceVersion} delivery marker claims target format v${generation.targetVersion}`)
      }
      if (deliveryId !== undefined && deliveryId !== this.input.sourceHeader.id) this.foreignDeliverySeq = event.seq
    }
    if (event['ignorable'] === true && !generation.vocabulary.has(event.type)) {
      // Unknown ignorable events keep their unvalidated envelope references: released admission never checked
      // `sourceEventSeqs` or `surfaceOp` on them and the target generation does not interpret either, so only `seq` moves.
      const opaque = generation.namespaceOpaque(event)
      this.mapping.push(targetSeq)
      context.emitEvent(opaque.seq === targetSeq ? opaque : { ...opaque, seq: targetSeq })
      return
    }
    if (!generation.vocabulary.has(event.type)) {
      throw new SessionFormatUnsupportedMigrationError(
        `format v${generation.sourceVersion} contains unknown event type ${JSON.stringify(event.type)} at seq ${event.seq}`,
      )
    }
    const remapped = remapReleasedReferences(event, targetSeq, this.mapping, generation)
    this.mapping.push(targetSeq)
    const rewritten = mapReleasedEventMessages(remapped, (message) => {
      const source = message['source']
      if (!isSessionFormatJsonObject(source)) return message
      const converted = rewriteReleasedMessageSource(source, event.seq, message['role'])
      return converted === source ? message : { ...message, source: converted }
    }, generation)
    context.emitEvent(migrateReleasedEventContent(liftReleasedToolResult(rewritten, generation), generation))
  }

  transformRun(run: SessionFormatEventRun, context: SessionFormatMigrationContext): void {
    for (const event of run.expand()) this.transformEvent(event, context)
  }

  private observeRestart(event: SessionFormatEvent): number | undefined {
    const data = event.data
    const interrupted = event.type === 'turn/start' && this.turn !== undefined && !this.stepOpen
      && this.nextTurnSpliced && isSessionFormatJsonObject(data) && data['turn'] === this.turn + 1
      ? this.turn : undefined
    this.nextTurnSpliced = event.type === 'agent/inbox/spliced' && isSessionFormatJsonObject(data)
      && data['target'] === 'next-turn' && Array.isArray(data['inserted']) && data['inserted'].length > 0
    if (event.type === 'turn/start' && isSessionFormatJsonObject(data) && typeof data['turn'] === 'number') {
      this.turn = data['turn']
    } else if (event.type === 'turn/end') {
      // Target validation refuses a turn boundary that crosses an open step, so only `step/*` clears `stepOpen`.
      this.turn = undefined
    } else if (event.type === 'step/start') {
      this.stepOpen = true
    } else if (event.type === 'step/end') {
      this.stepOpen = false
    }
    return interrupted
  }

  finish(context: SessionFormatMigrationContext): number {
    const generation = this.generation
    const label = `V${generation.sourceVersion}`
    const cut = sessionFormatCount(this.cut, `${label} inherited event count`)
    const sourceCut = sessionFormatCount(this.sourceCut, `${label} source inherited event count`)
    // Catalog payloads belong to this Session only after the final inherited cut.
    const existingCatalogs = new Map<string, SessionFormatJsonObject>()
    for (const data of this.catalogs) {
      const fact = releasedCatalogFact(data, 'subagent/catalog', generation)
      const id = fact['childId'] as string
      if (existingCatalogs.has(id)) throw new SessionFormatUnsupportedMigrationError(`duplicate catalog child ${id}`)
      existingCatalogs.set(id, fact)
    }
    if (this.input.sourceInheritedEventCount !== undefined && sourceCut !== this.input.sourceInheritedEventCount) {
      throw new SessionFormatError(`format v${generation.sourceVersion} inherited cut disagrees with its source marker`)
    }
    if (this.foreignDeliverySeq !== undefined
      && (this.input.sourceHeader.parentSession === undefined || this.foreignDeliverySeq >= sourceCut)) {
      throw new SessionFormatError('current-generation delivery marker names the wrong Session')
    }
    for (const source of this.candidates) {
      const id = source['childId'] as string
      const existing = existingCatalogs.get(id)
      const fact = releasedChildCatalogFact(source, generation)
      if (existing !== undefined) {
        if (existing['childCreatedAt'] !== source['childCreatedAt']) {
          throw new SessionFormatUnsupportedMigrationError(`${childCatalogSubject(source)} conflicts with its parent catalog`)
        }
        if (fact !== undefined && ['mode', 'label'].some(key => existing[key] !== fact[key])) {
          throw new SessionFormatUnsupportedMigrationError(`${childCatalogSubject(source)} conflicts with its parent catalog`)
        }
        continue
      }
      const entry = fact ?? { version: 1, childId: id, childCreatedAt: source['childCreatedAt'] as number, mode: 'unknown' }
      existingCatalogs.set(id, entry)
      context.emitEvent({ type: 'subagent/catalog',
        seq: this.nextSeq++, time: this.time, data: entry })
    }
    return cut
  }
}
