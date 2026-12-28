/**
 * Pure package-local chunk closure: the sibling chunks one client entry's
 * materialization requires synchronously from the prologue.
 * @module @deepseek-ai/dsh-client-modules/chunk-closure
 */

import { CLIENT_CHUNK_FILE, prologueRequires } from './chunks.ts'

/** One package-local chunk file the entry's materialization requires from its prologue. */
export interface SyncChunk {
  /** Published chunk file name (`client.*.js`). */
  fileName: string
  /** Exact build artifact bytes served with the entry's revision. */
  bundle: Uint8Array
}

/**
 * The transitive package-local chunk files a client entry's materialization can
 * require synchronously. CJS client bundles hoist their interop helpers into a
 * shared chunk that every sibling chunk's prologue requires; the browser's
 * synchronous `require` only resolves already-registered factories, so every
 * combo carrying the entry must register those chunk factories first.
 * @param entry - the entry bundle's source text.
 * @param chunks - readable sibling chunk sources keyed by file name.
 * @returns the required chunk file names in deterministic (sorted) order.
 */
export function chunkClosure(entry: string, chunks: ReadonlyMap<string, string>): string[] {
  const present = new Set([...chunks.keys()].filter(name => CLIENT_CHUNK_FILE.test(name) && name !== 'client.js'))
  const requiresOf = new Map<string, string[]>()
  for (const name of present) {
    requiresOf.set(name, chunkRequires(chunks.get(name) as string, present))
  }
  const closure = new Set<string>(chunkRequires(entry, present))
  const stack = [...present]
  while (stack.length > 0) {
    const name = stack.pop() as string
    for (const required of requiresOf.get(name) ?? []) {
      if (!closure.has(required)) {
        closure.add(required)
        stack.push(required)
      }
    }
  }
  return [...closure].sort()
}

/**
 * Package-local chunk files one emitted bundle requires.
 *
 * A minified emission puts the whole factory on one line, where the prologue
 * pattern cannot match; the relative chunk require still names a factory the
 * combo must register before materialization, so every relative require naming
 * a published chunk file counts.
 * @param code - one emitted client bundle or chunk.
 * @param present - chunk file names the entry's directory publishes.
 * @returns the required chunk file names, deduplicated.
 */
function chunkRequires(code: string, present: ReadonlySet<string>): string[] {
  const specs = new Set(prologueRequires(code))
  for (const match of code.matchAll(/require\("(\.[^"]+)"\)/gu)) specs.add(match[1] as string)
  return [...specs]
    .map(spec => spec.startsWith('./') ? spec.slice(2) : undefined)
    .filter((target): target is string => target !== undefined && present.has(target))
}
