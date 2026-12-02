/** Generation facts of the V4→V5 edge; the shared implementation reads them as a profile. */

import type { ReleasedGeneration } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { RELEASED_V4_EVENT_TYPES, namespaceV4OpaqueEvent } from './extension-identities.ts'

/** The V5 generation as the V4→V5 edge writes and validates it. */
export const releasedV5Generation: ReleasedGeneration = {
  sourceVersion: 4,
  targetVersion: 5,
  // Tool-change tags stay unnamespaced: V5 binds `headerSeq` to a `tool-addition` block by that tag.
  sourceBlockTypes: new Set([
    'text', 'reasoning', 'image', 'file', 'tool-call', 'tool-result', 'tool-addition', 'tool-removal',
  ]),
  refusesDeferredToolSchema: false,
  peerMessages: true,
  catalogChildNames: true,
  nativeChildNames: false,
  headerBackend: true,
  vocabulary: RELEASED_V4_EVENT_TYPES,
  namespaceOpaque: namespaceV4OpaqueEvent,
}
