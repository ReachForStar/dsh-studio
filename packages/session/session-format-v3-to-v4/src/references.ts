/** Remap released local event references after interrupted-turn insertion. */

import { SessionFormatError, isSessionFormatJsonObject, sessionFormatCount } from '@deepseek-ai/dsh-session-format'
import type { SessionFormatEvent, SessionFormatJsonObject, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import { releasedV4Generation } from './generation.ts'
import type { ReleasedGeneration } from './generation.ts'

function object(value: SessionFormatJsonValue | undefined, generation: ReleasedGeneration): SessionFormatJsonObject {
  if (!isSessionFormatJsonObject(value)) throw new SessionFormatError(`V${generation.sourceVersion} event reference container must be an object`)
  return value
}

/**
 * Remap first-party local references, retaining generation-qualified captures and numeric payloads.
 * @param event - first-party source event before envelope renumbering.
 * @param seq - target event position.
 * @param mapping - target positions of all earlier source events.
 * @param generation - generation whose diagnostics labels apply.
 * @returns the event with target coordinates; unchanged events retain their identity.
 */
export function remapReleasedReferences(
  event: SessionFormatEvent, seq: number, mapping: readonly number[], generation: ReleasedGeneration,
): SessionFormatEvent {
  const label = `V${generation.sourceVersion}`
  if (seq === event.seq) return event
  const reference = (value: SessionFormatJsonValue | undefined): number => {
    const source = sessionFormatCount(value, `${label} source event reference`)
    const target = mapping[source]
    if (source >= event.seq || target === undefined) throw new SessionFormatError(`${label} reference must name an earlier source event`)
    return target
  }
  const references = (value: SessionFormatJsonValue | undefined): number[] => {
    if (!Array.isArray(value)) throw new SessionFormatError(`${label} event references must be an array`)
    return value.map(reference)
  }
  let data = event.data
  switch (event.type) {
    case 'command/done': {
      const source = object(data, generation)
      if (source['sourceEventSeq'] !== undefined) data = { ...source, sourceEventSeq: reference(source['sourceEventSeq']) }
      break
    }
    case 'compaction/summary':
    case 'compaction/prune': {
      const source = object(data, generation)
      const range = object(source['shadowedRange'], generation)
      data = { ...source, shadowedRange: { ...range, start: reference(range['start']), end: reference(range['end']) }, shadowedSeqs: references(source['shadowedSeqs']) }
      break
    }
    case 'session/title':
    case 'session/title-llm-request': {
      const source = object(data, generation)
      data = { ...source, messageSeqs: references(source['messageSeqs']) }
      break
    }
    case 'image/offload': {
      const source = object(data, generation)
      const targets = source['targets']
      if (!Array.isArray(targets)) throw new SessionFormatError(`${label} image offload targets must be an array`)
      data = { ...source, targets: targets.map((value: SessionFormatJsonValue) => {
        const target = object(value, generation)
        return { ...target, seq: reference(target['seq']) }
      }) }
      break
    }
  }
  const surface = event['surfaceOp']
  const range = surface === undefined || surface === 'append' ? undefined : object(surface, generation)
  return {
    ...event, seq, data,
    ...(event['sourceEventSeqs'] === undefined ? {} : { sourceEventSeqs: references(event['sourceEventSeqs']) }),
    ...(range === undefined ? {} : { surfaceOp: { ...range, startSeq: reference(range['startSeq']), endSeq: reference(range['endSeq']) } }),
  }
}

/**
 * Remap first-party local V3 references, retaining generation-qualified captures and numeric payloads.
 * @param event - first-party source event before envelope renumbering.
 * @param seq - target event position.
 * @param mapping - target positions of all earlier source events.
 * @returns the event with target coordinates; unchanged events retain their identity.
 */
export function remapV3References(event: SessionFormatEvent, seq: number, mapping: readonly number[]): SessionFormatEvent {
  return remapReleasedReferences(event, seq, mapping, releasedV4Generation)
}
