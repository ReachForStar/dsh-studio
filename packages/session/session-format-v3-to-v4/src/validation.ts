/** Native metadata and generation-owned relationship validation. */

import { isAbsolute } from 'node:path'
import { SessionFormatError, SessionFormatUnsupportedMigrationError, isSessionFormatJsonObject, sessionFormatCount } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatArtifact, SessionFormatEvent, SessionFormatJsonObject, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'
import { assertReleasedDeveloperData } from './developer.ts'
import { assertReleasedLifecycleRelationships } from './relationships.ts'
import { assertReleasedMessageSources } from './message-sources.ts'
import { releasedCatalogFact } from './facts.ts'
import { assertReleasedRetiredSyntax } from './retired-syntax.ts'
import { assertReleasedSystemMessageFields } from './system-message.ts'
import { assertReleasedForkResult } from './fork-result.ts'
import { assertReleasedToolResultMessage } from './tool-role.ts'

/**
 * Validate the exact native logical header.
 * @param header - decoded or otherwise untrusted Session header candidate.
 * @param generation - generation whose target version defines the accepted fields.
 */
export function assertReleasedHeader(header: unknown, generation: ReleasedGeneration): void {
  const format = `format v${generation.targetVersion}`
  if (!isSessionFormatJsonObject(header) || header['version'] !== generation.targetVersion) throw new SessionFormatError(`expected ${format} header`)
  const required = ['version', 'id', 'createdAt', 'isSeeded', 'delegationDepth']
  const allowed = new Set([...required, 'cwd', 'parentSession', 'origin', 'agentPreset',
    ...(generation.headerBackend ? ['backend'] : [])])
  const missing = required.find(key => !Object.hasOwn(header, key))
  const unexpected = Object.keys(header).find(key => !allowed.has(key))
  if (missing !== undefined) throw new SessionFormatError(`${format} header lacks required field ${missing}`)
  if (unexpected !== undefined) throw new SessionFormatError(`${format} header has unexpected field ${unexpected}`)
  if (typeof header.id !== 'string') throw new SessionFormatError(`${format} header id must be a string`)
  sessionFormatCount(header.createdAt, `${format} header createdAt`)
  sessionFormatCount(header.delegationDepth, `${format} header delegationDepth`)
  if (typeof header.isSeeded !== 'boolean') throw new SessionFormatError(`${format} header isSeeded must be boolean`)
  if (header.cwd !== undefined && (typeof header.cwd !== 'string' || !isAbsolute(header.cwd))) {
    throw new SessionFormatError(`${format} header cwd must be absolute`)
  }
  for (const key of ['parentSession', 'agentPreset']) {
    if (header[key] !== undefined && typeof header[key] !== 'string') {
      throw new SessionFormatError(`${format} header ${key} must be a string`)
    }
  }
  if (header.origin !== undefined && header.origin !== 'subagent' && header.origin !== 'side' && header.origin !== 'rewind') {
    throw new SessionFormatError(`${format} header origin must be "subagent", "side", or "rewind"`)
  }
  if (generation.headerBackend && header.backend !== undefined && header.backend !== 'dsh' && header.backend !== 'pi') {
    throw new SessionFormatError(`${format} header backend must be "dsh" or "pi"`)
  }
}

/**
 * Validate the exact native V4 logical header.
 * @param header - decoded or otherwise untrusted V4 Session header candidate.
 */
export function assertReleasedV4Header(header: unknown): void {
  assertReleasedHeader(header, releasedV4Generation)
}

/**
 * Validate inheritance, vocabulary, native message admission, and
 * lifecycle, compaction, tool, retry, title, command, catalog, and delivery ownership.
 * Installed Session restoration owns common event envelopes and message acceptance.
 * @param artifact - complete detached target-generation artifact.
 * @param knownEventTypes - event types understood by the installed Session package.
 * @param generation - generation whose target rules and diagnostics apply.
 * @returns the same validated artifact and event objects.
 */
export function restoreReleasedArtifact(
  artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>, generation: ReleasedGeneration,
): SessionFormatArtifact {
  const format = `format v${generation.targetVersion}`
  assertReleasedHeader(artifact.header, generation)
  const cut = sessionFormatCount(artifact.inheritedEventCount, `${format} inherited event count`)
  if (cut > artifact.events.length) throw new SessionFormatError(`${format} inherited event count exceeds its events`)
  if (!artifact.header.isSeeded && cut !== 0) throw new SessionFormatError(`unseeded ${format} Session has inherited events`)
  let lastInheritedMarker: number | undefined
  for (const [index, event] of artifact.events.entries()) {
    if (!knownEventTypes.has(event.type) && event['ignorable'] !== true) {
      throw new SessionFormatUnsupportedMigrationError(
        `${format} contains unknown event type ${JSON.stringify(event.type)} at seq ${index}`,
      )
    }
    if (event.seq !== index) throw new SessionFormatError(`${format} event ${index} is not dense`)
    if (!knownEventTypes.has(event.type)) continue
    assertReleasedRetiredSyntax(event, generation)
    assertReleasedSystemMessageFields(event, generation)
    assertReleasedToolResultMessage(event, generation)
    assertReleasedForkResult(event, generation)
    if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data)
      && event.data['inherited'] === true) lastInheritedMarker = index
  }
  if (artifact.header.isSeeded && lastInheritedMarker !== cut) {
    throw new SessionFormatError(`${format} seeded header disagrees with its last inherited end-seed marker`)
  }
  if (!artifact.header.isSeeded && lastInheritedMarker !== undefined) {
    throw new SessionFormatError(`${format} unseeded Session contains an inherited end-seed marker`)
  }
  assertReleasedRelationships(artifact, knownEventTypes, generation)
  return artifact
}

/**
 * Validate V4 inheritance, vocabulary, native message admission, and
 * lifecycle, compaction, tool, retry, title, command, catalog, and delivery ownership.
 * @param artifact - complete detached V4 artifact.
 * @param knownEventTypes - event types understood by the installed Session package.
 * @returns the same validated artifact and event objects.
 */
export function restoreReleasedV4Artifact(artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>): SessionFormatArtifact {
  return restoreReleasedArtifact(artifact, knownEventTypes, releasedV4Generation)
}

/**
 * Validate delivery generation and active-generation coordinates before evaluating ownership.
 * @param event - decoded event whose delivery payload may be inspected.
 * @param currentVersion - generation whose watermark coordinates are active.
 * @returns the active delivery's nonempty Session id, or undefined for other events and generations.
 */
export function validateDeliveryAccepted(event: SessionFormatEvent, currentVersion: number): string | undefined {
  if (event.type !== 'session-log-deepseek/delivery-accepted') return undefined
  const data = event.data
  if (!isSessionFormatJsonObject(data)) throw new SessionFormatError('delivery-accepted data must be an object')
  const version = sessionFormatCount(data['sessionFormatVersion'] === undefined ? 0 : data['sessionFormatVersion'], 'delivery sessionFormatVersion')
  if (version !== currentVersion) return undefined
  const throughSeq = sessionFormatCount(data['throughSeq'], 'delivery throughSeq')
  if (throughSeq >= event.seq) throw new SessionFormatError('delivery throughSeq must precede its marker')
  const id = data['sessionId']
  if (typeof id !== 'string' || id.length === 0) throw new SessionFormatError('delivery requires a nonempty Session id')
  return id
}

/**
 * Validate native developer fields, message sources, lifecycle, catalog, and delivery
 * relationships without changing event vocabulary or tail recovery.
 * The owning admission stage rejects unknown required events;
 * unknown ignorable records retain their uninterpreted payloads.
 * @param artifact - decoded artifact with its final inherited cut.
 * @param knownEventTypes - installed event types whose payloads this reader interprets.
 * @param generation - generation whose target rules and diagnostics apply.
 */
export function assertReleasedRelationships(
  artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>, generation: ReleasedGeneration,
): void {
  const ids = new Set<string>()
  const names = new Set<string>()
  for (const event of artifact.events) {
    if (!knownEventTypes.has(event.type)) continue
    assertReleasedDeveloperData(event, generation)
    assertReleasedMessageSources(event, generation)
    const deliveryId = validateDeliveryAccepted(event, generation.targetVersion)
    if (deliveryId !== undefined
      && event.seq >= artifact.inheritedEventCount
      && deliveryId !== artifact.header.id) {
      throw new SessionFormatError('current-generation delivery marker names the wrong Session')
    }
    if (event.type === 'subagent/catalog' && event.seq >= artifact.inheritedEventCount) {
      const fact = nativeCatalogFact(event.data, generation)
      const id = fact['childId'] as string
      if (ids.has(id)) throw new SessionFormatError(`duplicate catalog child ${id}`)
      ids.add(id)
      if (!generation.nativeChildNames) continue
      // Sibling names are unique by construction, so a log that repeats one makes name lookup ambiguous.
      if (fact['name'] === undefined) continue
      const name = fact['name'] as string
      if (names.has(name)) throw new SessionFormatError(`duplicate catalog child name ${name}`)
      names.add(name)
    }
  }
  assertReleasedLifecycleRelationships(artifact, knownEventTypes, generation)
}

/**
 * Validate native developer fields, message sources, lifecycle, catalog, and delivery
 * relationships of one V4 artifact.
 * @param artifact - decoded V4 artifact with its final inherited cut.
 * @param knownEventTypes - installed event types whose payloads this reader interprets.
 */
export function assertReleasedV4Relationships(artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>): void {
  assertReleasedRelationships(artifact, knownEventTypes, releasedV4Generation)
}

/**
 * Validate an own native catalog payload: released versions, or a version-3 fact
 * whose child name the target generation declares.
 * @param value - native `subagent/catalog` payload.
 * @param generation - generation whose released payload versions and native name rules apply.
 * @returns validated catalog payload.
 */
function nativeCatalogFact(value: SessionFormatJsonValue, generation: ReleasedGeneration): SessionFormatJsonObject {
  if (!generation.nativeChildNames || !isSessionFormatJsonObject(value) || value['version'] !== 3) {
    return releasedCatalogFact(value, 'subagent/catalog', generation)
  }
  if (typeof value['childId'] !== 'string'
    || (value['mode'] !== 'continuable' && value['mode'] !== 'external')
    || typeof value['name'] !== 'string'
    || !/^[a-z][a-z0-9-]{0,31}$/u.test(value['name'])
    || value['name'] === 'lead'
    || (value['mode'] === 'continuable' && typeof value['label'] !== 'string')
    || (value['label'] !== undefined && typeof value['label'] !== 'string')) {
    throw new SessionFormatError('subagent/catalog requires a supported versioned catalog fact')
  }
  sessionFormatCount(value['childCreatedAt'], 'catalog child creation time')
  return value
}
