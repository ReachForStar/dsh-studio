// Paper workbench global panel: the first-class entry that carries a paper
// through reading, experimentation (the harness conversation itself), writing,
// and version control at the same time. It occupies the root-scoped `main`
// slot beside the Plugins page and declares the two session-maybe child seats
// the embedded stages fill: the paper reader page (registered by
// ui-paper-reader) and the shared Conversation body (registered by this
// package). Writing and version reuse this package's LaTeX and Git panels.

import { useCallback, useState } from 'react'
import type {
  PropsLocale, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the layout panel selection face (ctx.layout.selectPanel).
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the sidebar-right navigation face (ctx.sidebarRight.openTab).
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
// Type-only: pulls the workspace-session slot hooks (useSessions/useWorkspaces).
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { PaperWorkbenchConversationInjected } from './PaperWorkbenchConversation.tsx'
import { GitPanel } from './GitPanel.tsx'
import { LatexPanel } from './LatexPanel.tsx'
import css from './PaperWorkbenchPage.module.css'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** Session-optional paper reader page contributed by the mounted reader plugin. */
    'paper.workbench.read': { kind: 'single'; scope: 'session-maybe' }
    /** Session-optional Conversation body the workbench renders in place. */
    'paper.workbench.conversation': {
      kind: 'single'
      scope: 'session-maybe'
      inject: PaperWorkbenchConversationInjected
    }
  }
}

/** Callbacks the page uses to reach the session-only reader when it is embedded. */
export interface PaperWorkbenchPageInjected {
  /**
   * Return the frame to the Conversation without changing the selected Session.
   * @returns nothing.
   */
  readonly showConversation: () => void
  /**
   * Open the right Sidebar's paper reader tab.
   * @returns false when this deployment mounts no paper reader.
   */
  readonly openPaperReader: () => boolean
}

/** Props: the `main` slot share, the ui-polish copy seat, the child render share, and the injected navigation. */
export type PaperWorkbenchPageProps = PropsRuntime<'main'>
  & PropsLocale<'ui-polish'>
  & PropsRenderSlots<'paper.workbench.read' | 'paper.workbench.conversation'>
  & PaperWorkbenchPageInjected

/**
 * Render the four-stage paper workbench as one screen.
 *
 * Every stage keeps its own mounted subtree: the reader page and the
 * Conversation body render through their child seats, while writing and
 * version embed this package's panels. Stages never swap through a tab state,
 * so switching focus cannot unmount and reload the Conversation or the reader.
 * @param props - composed slot props and the injected navigation helpers.
 * @returns the workbench page.
 */
export function PaperWorkbenchPage(props: PaperWorkbenchPageProps) {
  const { showConversation, openPaperReader, renderSlot, t } = props
  const [readerUnavailable, setReaderUnavailable] = useState(false)

  const openReader = useCallback((): void => {
    showConversation()
    setReaderUnavailable(!openPaperReader())
  }, [showConversation, openPaperReader])

  const readFallback = (
    <section className={css.intro}>
      <h3>{t('paper.readTitle')}</h3>
      <p>{t('paper.readBody')}</p>
      <button type="button" className={css.primary} onClick={openReader}>
        {t('paper.openReader')}
      </button>
      {readerUnavailable ? <p className={css.notice}>{t('paper.readerUnavailable')}</p> : null}
    </section>
  )

  return (
    <div className={css.page}>
      <header className={css.header}>
        <h1 className={css.title}>{t('paper.workbench')}</h1>
      </header>
      <div className={css.grid}>
        <section className={css.pane} aria-label={t('paper.read')}>
          <h2 className={css.paneTitle}>{t('paper.read')}</h2>
          <div className={css.paneBody}>
            {renderSlot('paper.workbench.read', {}, { fallback: readFallback })}
          </div>
        </section>
        <section className={css.pane} aria-label={t('paper.experiment')}>
          <h2 className={css.paneTitle}>{t('paper.experiment')}</h2>
          <div className={css.paneBody}>
            {renderSlot('paper.workbench.conversation', {}, {
              fallback: <p className={css.notice}>{t('paper.conversationUnavailable')}</p>,
            })}
          </div>
        </section>
        <section className={css.pane} aria-label={t('paper.write')}>
          <h2 className={css.paneTitle}>{t('paper.write')}</h2>
          <div className={css.paneBody}>
            <LatexPanel {...props} />
          </div>
        </section>
        <section className={css.pane} aria-label={t('paper.version')}>
          <h2 className={css.paneTitle}>{t('paper.version')}</h2>
          <div className={css.paneBody}>
            <GitPanel {...props} />
          </div>
        </section>
      </div>
    </div>
  )
}
