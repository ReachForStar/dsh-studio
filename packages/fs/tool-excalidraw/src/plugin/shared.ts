/**
 * Shared cordis-plugin plumbing: resolve the drawing target from the calling
 * agent's workspace and the parameter/schema fragments every tool reuses.
 * @module
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { WorkspaceRegistry } from '@deepseek-ai/dsh-workspace'
import { workspaceError } from '../errors.ts'
import { sceneTarget, type SceneTarget } from '../scene.ts'

/** Drawing parameter shared by every plugin tool. */
export const drawingParameter = {
  type: 'string',
  description: 'Drawing id; omit for the default drawing (`scene.json`).',
} as const

/** Resolve the directory of the workspace owning the calling session, if any. */
function workspacePathOf(ctx: Context, sessionId: unknown): string | undefined {
  const registry: WorkspaceRegistry | undefined = ctx.get('workspaceRegistry')
  if (registry === undefined || typeof sessionId !== 'string') return undefined
  // Compare as plain strings: a host could store the ids in any string shape,
  // and `as never` would silently never match.
  const workspace = registry.list().find(entry => entry.sessionIds.some(id => String(id) === sessionId))
  return workspace === undefined ? undefined : registry.environments.mainDirectory(workspace.defaultEnvironmentId)
}

/**
 * Resolve the scene target from the calling session's workspace or cwd.
 * @param ctx - host context carrying the workspace registry.
 * @param exec - the tool execution context.
 * @param drawing - drawing id from the call; omitted means the default drawing.
 * @returns the resolved target, or undefined when the session owns no workspace.
 */
export function targetOf(ctx: Context, exec: ToolRunContext, drawing?: unknown): SceneTarget | undefined {
  const workspacePath = workspacePathOf(ctx, exec.agent?.session.id)
  const id = typeof drawing === 'string' && drawing.trim().length > 0 ? drawing : undefined
  if (workspacePath !== undefined) return sceneTarget(workspacePath, id)
  const cwd = exec.agent?.session.header.cwd
  return cwd === undefined || cwd.length === 0 ? undefined : sceneTarget(cwd, id)
}

/**
 * Resolve a target or fail with the tool-specific workspace failure.
 * @param ctx - host context.
 * @param exec - tool execution context.
 * @param drawing - drawing id from the call.
 * @param tool - tool name for the failure message.
 * @returns the resolved scene target.
 */
export function requireTarget(ctx: Context, exec: ToolRunContext, drawing: unknown, tool: string): SceneTarget {
  const target = targetOf(ctx, exec, drawing)
  if (target === undefined) throw workspaceError(tool)
  return target
}

/**
 * Build the generic call card every Excalidraw tool presents.
 * @param title - localized-free English card title shown while the call runs.
 * @param rawInput - one-line argument summary.
 * @returns the card the tool-call view renders.
 */
export function cardOf(title: string, rawInput: string): {
  card: 'generic'
  title: string
  kind: 'other'
  rawInput: string
} {
  return { card: 'generic', title, kind: 'other', rawInput }
}

/** Result fields every drawing-scoped tool reports. */
export const drawingResultFields = {
  ok: { type: 'boolean', required: true },
  cwd: { type: 'string', required: true },
  drawing: { type: 'string', required: true },
} as const

/** The optional SVG preview field every mutating tool reports. */
export const previewSvgField = {
  previewSvg: { type: 'string', description: 'SVG preview of the current scene for UI display.' },
} as const

/**
 * Presentation metadata for results carrying a scene preview.
 * @param value - the tool result value.
 * @returns the preview metadata; `previewSvg` is null when the result has none.
 */
export function previewMeta(value: Record<string, unknown>): { previewSvg: string | null } {
  return { previewSvg: typeof value['previewSvg'] === 'string' ? value['previewSvg'] : null }
}
