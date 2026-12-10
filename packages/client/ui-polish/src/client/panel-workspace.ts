/** Workspace lookup shared by the ui-polish conversation-view and global-panel surfaces. */
import type { WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Resolve the workspace path that owns the current session.
 * @param sessionId - current session id, or undefined before selection.
 * @param items - the caller-projected workspace list.
 * @returns the owning workspace path, or undefined when none accounts for the session.
 */
export function workspacePathOf(
  sessionId: string | undefined,
  items: readonly WorkspaceView[],
): string | undefined {
  if (sessionId === undefined) return undefined
  return items.find(item => item.sessionIds.includes(sessionId as SessionId))?.path
}

/**
 * Resolve the workspace path of the session the main Conversation shows.
 *
 * A root-scoped panel (such as the paper workbench) has no `useSession`; the
 * sessions list marks the viewed Session with its `mainView` retention count.
 * @param list - the sessions list snapshot (`ctx.sessions.list`).
 * @param items - the caller-projected workspace list.
 * @returns the viewed Session's workspace path, or undefined when none is shown.
 */
export function viewedWorkspacePathOf(
  list: { readonly byId: Readonly<Record<string, { readonly retainedBy: { readonly mainView?: number } }>> },
  items: readonly WorkspaceView[],
): string | undefined {
  const viewed = Object.entries(list.byId)
    .find(([, row]) => (row.retainedBy.mainView ?? 0) > 0)
  if (viewed === undefined) return undefined
  return workspacePathOf(viewed[0], items)
}
