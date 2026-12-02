/** Generation facts of the V5→V6 edge; the shared implementation reads them as a profile. */

import type { ReleasedGeneration } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { RELEASED_V5_EVENT_TYPES, namespaceV5OpaqueEvent } from './extension-identities.ts'

/**
 * The V6 generation as the V5→V6 edge writes and validates it.
 *
 * Every V5 declaration remains valid here: the generation widened message-source
 * variants and header `origin`, and added source kinds, without removing or
 * renaming anything a V5 writer can emit. The profile therefore repeats the V5
 * feature set instead of describing a structural conversion.
 */
export const releasedV6Generation: ReleasedGeneration = {
  sourceVersion: 5,
  targetVersion: 6,
  sourceBlockTypes: new Set([
    'text', 'reasoning', 'image', 'file', 'tool-call', 'tool-result', 'tool-addition', 'tool-removal',
  ]),
  refusesDeferredToolSchema: false,
  peerMessages: true,
  catalogChildNames: true,
  nativeChildNames: false,
  headerBackend: true,
  vocabulary: RELEASED_V5_EVENT_TYPES,
  namespaceOpaque: namespaceV5OpaqueEvent,
}
