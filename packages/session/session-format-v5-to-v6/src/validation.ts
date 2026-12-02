/** Native V6 metadata and generation-owned relationship validation. */

import type { SessionFormatArtifact } from '@deepseek-ai/dsh-session-format'
import {
  assertReleasedHeader, assertReleasedRelationships, restoreReleasedArtifact,
} from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV6Generation } from './generation.ts'

/**
 * Validate the exact native V6 logical header.
 * @param header - decoded or otherwise untrusted V6 Session header candidate.
 */
export function assertReleasedV6Header(header: unknown): void {
  assertReleasedHeader(header, releasedV6Generation)
}

/**
 * Validate V6 inheritance, vocabulary, native message admission, and lifecycle,
 * compaction, tool, retry, title, command, catalog, and delivery ownership.
 * Installed Session restoration owns common event envelopes and message acceptance.
 * @param artifact - complete detached V6 artifact.
 * @param knownEventTypes - event types understood by the installed Session package.
 * @returns the same validated artifact and event objects.
 */
export function restoreReleasedV6Artifact(artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>): SessionFormatArtifact {
  return restoreReleasedArtifact(artifact, knownEventTypes, releasedV6Generation)
}

/**
 * Validate native developer fields, message sources, lifecycle, catalog, and delivery
 * relationships of one V6 artifact.
 * @param artifact - decoded V6 artifact with its final inherited cut.
 * @param knownEventTypes - installed event types whose payloads this reader interprets.
 */
export function assertReleasedV6Relationships(artifact: SessionFormatArtifact, knownEventTypes: ReadonlySet<string>): void {
  assertReleasedRelationships(artifact, knownEventTypes, releasedV6Generation)
}
