/**
 * Arms the paper workbench for the New-session click and re-selects it after
 * the Session navigation reveals the Conversation.
 *
 * The Workspace action is asynchronous: it creates or reuses a Session and then
 * selects the Conversation panel. Selecting the workbench in the click handler
 * would be overwritten by that later reveal, so the watcher re-selects the
 * workbench when the panel becomes the Conversation.
 */

/** The main-panel selection source the reveal watches. */
export interface NewSessionPanelInfo {
  getSnapshot(): { readonly activePanelId: string | null }
  subscribe(fn: () => void): () => void
}

/** One armed New-session reveal. */
export interface NewSessionReveal {
  /** Arm the reveal for the current New-session click. */
  notify(): void
  /** Stop watching and drop any pending reveal. */
  dispose(): void
}

/** How long a click waits for its navigation before it is dropped. */
const REVEAL_TIMEOUT_MS = 10_000

/**
 * Watch the main-panel selection for the reveal a New-session click causes.
 * @param panelInfo - main-panel selection source.
 * @param selectWorkbench - selects the paper workbench panel.
 * @returns the arm/dispose handle.
 */
export function watchNewSessionReveal(
  panelInfo: NewSessionPanelInfo,
  selectWorkbench: () => void,
): NewSessionReveal {
  let armed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const disarm = (): void => {
    armed = false
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  const settle = (): void => {
    if (!armed) return
    // Our own selection and any other non-Conversation panel keep the arm;
    // only the navigation's Conversation reveal completes it.
    if (panelInfo.getSnapshot().activePanelId !== null) return
    disarm()
    selectWorkbench()
  }
  const unsubscribe = panelInfo.subscribe(settle)
  return {
    notify(): void {
      disarm()
      armed = true
      timer = setTimeout(disarm, REVEAL_TIMEOUT_MS)
      // The click intended a new Session; show the workbench even if the
      // navigation never emits a Conversation reveal (an already-open
      // Conversation, or a creation that failed).
      selectWorkbench()
    },
    dispose(): void {
      disarm()
      unsubscribe()
    },
  }
}
