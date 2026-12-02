/** Historical child identity reduced to the fields required by a parent's catalog. */

import type { SessionFormatArtifact, SessionFormatJsonObject, SessionFormatJsonValue } from '@deepseek-ai/dsh-session-format'
import {
  releasedCatalogFact, releasedChildCatalogFact, releasedHistoricalChildCatalogSource,
} from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'
import { releasedV5Generation } from './generation.ts'

export { childCatalogSource, childCatalogSubject } from '@deepseek-ai/dsh-session-format-v3-to-v4/internal'

/**
 * Collect a child's own descriptor without requiring one before its parent catalog is read.
 * @param artifact - validated historical child artifact with its exact inherited cut.
 * @returns compact child identity and descriptor evidence with validated discovery fields for catalog completion.
 * @throws SessionFormatError when a supported own descriptor has invalid discovery fields.
 */
export function historicalChildCatalogSource(artifact: SessionFormatArtifact): SessionFormatJsonObject {
  return releasedHistoricalChildCatalogSource(artifact, releasedV5Generation)
}

/**
 * Interpret only the discovery fields of known historical descriptors.
 * @param source - validated child evidence.
 * @returns a catalog fact, or undefined without exactly one supported own descriptor.
 */
export function childCatalogFact(source: SessionFormatJsonObject): SessionFormatJsonObject | undefined {
  return releasedChildCatalogFact(source, releasedV5Generation)
}

/**
 * Validate the historical fields used for catalog membership without interpreting extensions.
 * @param value - catalog payload or prepared historical discovery fact.
 * @param subject - event type or child identity used in rejection diagnostics.
 * @returns validated catalog payload.
 */
export function catalogFact(value: SessionFormatJsonValue, subject = 'subagent/catalog'): SessionFormatJsonObject {
  return releasedCatalogFact(value, subject, releasedV5Generation)
}
