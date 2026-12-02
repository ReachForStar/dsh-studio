/** Mandatory native V5 relationships; incomplete tails retain their open transactions. */

import type { SessionFormatArtifact } from '@deepseek-ai/dsh-session-format'
import { assertReleasedLifecycleRelationships } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

/**
 * Validate native V5 lifecycle and ownership facts without rewriting any event.
 * @param artifact - artifact whose V5 envelopes and messages have been admitted.
 * @param knownEventTypes - installed event types whose payloads this reader interprets.
 */
export function assertV5LifecycleRelationships(artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>): void {
  assertReleasedLifecycleRelationships(artifact, knownEventTypes, releasedV5Generation)
}
