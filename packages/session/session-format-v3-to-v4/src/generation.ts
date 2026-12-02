/** Generation facts that separate the adjacent released edges V3→V4 and V4→V5. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { RELEASED_V3_EVENT_TYPES, namespaceV3OpaqueEvent } from './extension-identities.ts'

/**
 * Every choice one adjacent edge makes where its successor edge differs.
 * Both edges share one implementation; each supplies its own profile so that
 * admission rules, vocabulary, and diagnostics stay exactly those of its own
 * generation.
 */
export interface ReleasedGeneration {
  /** Format version the edge reads and converts from. */
  readonly sourceVersion: 3 | 4 | 5
  /** Format version the edge writes and validates; diagnostics call it `format v<targetVersion>`. */
  readonly targetVersion: 4 | 5 | 6
  /** Content tags the source generation declares; any other tag becomes a `plugin:` name. */
  readonly sourceBlockTypes: ReadonlySet<string>
  /** Whether a source tool definition carrying `deferLoading` is refused, because the field exists only from V4 on. */
  readonly refusesDeferredToolSchema: boolean
  /** Whether `assistant/peer-message` carries messages and joins interpreted surfaces. */
  readonly peerMessages: boolean
  /** Whether released catalog facts may be version 3, which adds the child's name. */
  readonly catalogChildNames: boolean
  /** Whether an own version-3 catalog fact also needs native name spelling and unique sibling names. */
  readonly nativeChildNames: boolean
  /** Whether the logical header declares the `backend` field. */
  readonly headerBackend: boolean
  /** First-party event names the source generation recognizes. */
  readonly vocabulary: ReadonlySet<string>
  /** Namespace one ignorable identity the edge does not interpret. */
  readonly namespaceOpaque: (event: SessionFormatEvent) => SessionFormatEvent
}

/** The V4 generation as the V3→V4 edge writes and validates it. */
export const releasedV4Generation: ReleasedGeneration = {
  sourceVersion: 3,
  targetVersion: 4,
  sourceBlockTypes: new Set(['text', 'reasoning', 'image', 'file', 'tool-call', 'tool-result']),
  refusesDeferredToolSchema: true,
  peerMessages: false,
  catalogChildNames: false,
  nativeChildNames: true,
  headerBackend: false,
  vocabulary: RELEASED_V3_EVENT_TYPES,
  namespaceOpaque: namespaceV3OpaqueEvent,
}
