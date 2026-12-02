/**
 * Reading of endpoint-advertised model listings, shared by the discovery
 * surfaces so one listing quirk has one interpretation.
 * @module @deepseek-ai/dsh-llm/discovery-listing
 */

import type { LlmDiscoveredModel } from './types.ts'

/**
 * Keep the first entry for every model id. An endpoint that repeats an id, or
 * discloses an empty one, still serves the models it named: dropping the later
 * duplicates and the id-less entries loses no model, while denying every entry
 * would report a route nobody configured.
 * @param models - models the endpoint advertised, in listing order.
 * @returns the entries with empty ids and later duplicates dropped, in listing order.
 */
export function uniqueModelIds(models: readonly LlmDiscoveredModel[]): LlmDiscoveredModel[] {
  const seen = new Set<string>()
  const kept: LlmDiscoveredModel[] = []
  for (const model of models) {
    if (model.id.length === 0 || seen.has(model.id)) continue
    seen.add(model.id)
    kept.push(model)
  }
  return kept
}
