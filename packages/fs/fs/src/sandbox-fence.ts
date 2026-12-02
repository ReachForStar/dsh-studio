/**
 * The seam's shared sandbox fence: the per-call mode gate and the writable-root
 * containment check every enforcing backend applies before a mutation. Each
 * backend supplies how it re-canonicalizes its target identity and how it
 * compares one canonical key against a granted root; the denials stay here so a
 * local and a remote mutation refuse with the same message and the same
 * `FS_SANDBOX_DENIED` code.
 * @module @deepseek-ai/dsh-fs/sandbox-fence
 */

import { writableRoots } from '@deepseek-ai/dsh-sandbox'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import { FsError } from './types.ts'
import type { FsTarget } from './types.ts'

/**
 * Fence one mutation target by the per-call policy and return the target the
 * mutation must use. `danger-full-access` returns the caller's target unfenced;
 * `read-only` denies every mutation; `workspace-write` re-canonicalizes NOW, so
 * a symlink ancestor swapped since the caller resolved the target is caught,
 * requires the fresh target under a granted writable root, and hands the
 * mutation THAT fresh target rather than the stale one.
 * @param policy - the per-call mode, workspace root, and extra writable roots.
 * @param target - the caller's resolved target.
 * @param canonicalize - re-canonicalizes the target immediately before delegation.
 * @param isContained - whether one canonical target key lies under a granted root.
 * @returns the target the mutation must use.
 * @throws {FsError} `FS_SANDBOX_DENIED` when the mode refuses the target.
 */
export async function fenceWritableTarget(
  policy: SandboxExecutionPolicy,
  target: FsTarget,
  canonicalize: (target: FsTarget) => Promise<FsTarget>,
  isContained: (target: FsTarget, root: string) => boolean | Promise<boolean>,
): Promise<FsTarget> {
  if (policy.mode === 'danger-full-access') return target
  if (policy.mode === 'read-only') {
    throw new FsError(`cannot write "${target.displayPath}": file access denied under read-only mode`, 'FS_SANDBOX_DENIED')
  }
  const fresh = await canonicalize(target)
  let contained = false
  for (const root of writableRoots(policy)) {
    if (await isContained(fresh, root)) {
      contained = true
      break
    }
  }
  if (!contained) {
    throw new FsError(`cannot write "${target.displayPath}": file access denied under workspace-write mode`, 'FS_SANDBOX_DENIED')
  }
  return fresh
}
