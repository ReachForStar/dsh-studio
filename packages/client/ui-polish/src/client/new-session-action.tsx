/**
 * Switches to the paper workbench when the user starts a new Session.
 *
 * A Workspace represents one paper, so a new Session belongs in that paper's
 * workbench. The sidebar's New-session button runs the Workspace action itself,
 * and that action may reuse the blank Session already shown, so a Session-list
 * row is not a reliable signal. Wrapping the button catches the same click
 * after it bubbles out of the handler: by then the Session exists (or was
 * reused), and the workbench can take the main panel without racing the
 * Conversation reveal.
 */

import { createElement, useCallback, type ReactNode } from 'react'

/** Injected action for the New-session wrapper. */
export interface PaperNewSessionActionInjected {
  /** Arm the paper workbench reveal for this click. */
  readonly requestWorkbench: () => void
}

/** Props of the wrapper: the sidebar's button and the injected reveal action. */
export type PaperNewSessionActionProps = { readonly children?: ReactNode } & PaperNewSessionActionInjected

/**
 * Wrap the sidebar's New-session button and open the workbench after it runs.
 * @param props - the wrapped button and the reveal action.
 * @returns the wrapped button.
 */
export function PaperNewSessionAction({ children, requestWorkbench }: PaperNewSessionActionProps): ReactNode {
  // Bubble phase: the button's own handler already started the Session. Narrow
  // to a press on a button so a child control cannot arm the reveal.
  const onClick = useCallback((event: MouseEvent): void => {
    const target = event.target
    if (!(target instanceof Element) || target.closest('button') === null) return
    requestWorkbench()
  }, [requestWorkbench])
  return createElement('div', { onClick, 'data-paper-new-session': '' }, children)
}
