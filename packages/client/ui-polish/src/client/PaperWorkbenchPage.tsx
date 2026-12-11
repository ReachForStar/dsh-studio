// Paper workbench global panel: the first-class entry that carries a paper
// through reading, experimentation (the harness conversation itself), writing,
// version control, and drawing. It occupies the root-scoped `main` slot beside
// the Plugins page and declares the two session-maybe child seats the embedded
// stages fill: the paper reader page (registered by ui-paper-reader) and the
// shared Conversation body (registered by this package). Writing, version, and
// drawing reuse this package's LaTeX, Git, and Excalidraw panels.
//
// The five stages are separate sub-interfaces over one content area: a stage
// tab shows its pane at full size and hides the others without unmounting
// them, so returning to a stage never re-fetches or replays anything.

import { useCallback, useState, type ReactNode } from 'react'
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
import { ExcalidrawPanel } from './ExcalidrawPanel.tsx'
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

/** One stage of the workbench, with the copy key naming it. */
type Stage = 'read' | 'experiment' | 'write' | 'version' | 'draw'

/** Stage tabs in workbench order. */
const STAGES: readonly { readonly id: Stage; readonly label: `paper.${Stage}` }[] = [
  { id: 'read', label: 'paper.read' },
  { id: 'experiment', label: 'paper.experiment' },
  { id: 'write', label: 'paper.write' },
  { id: 'version', label: 'paper.version' },
  { id: 'draw', label: 'paper.draw' },
]

/** Callbacks the page uses to reach the session-only reader when it is not embedded. */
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
 * Render the four-stage paper workbench as a tabbed page.
 *
 * Each stage is a separate sub-interface filling the content area. Every stage
 * stays mounted and the inactive ones are hidden, so switching tabs cannot
 * unmount and reload the Conversation body or the reader page.
 * @param props - composed slot props and the injected navigation helpers.
 * @returns the workbench page.
 */
export function PaperWorkbenchPage(props: PaperWorkbenchPageProps) {
  const { showConversation, openPaperReader, renderSlot, t } = props
  const [stage, setStage] = useState<Stage>('read')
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

  const panes: readonly { readonly id: Stage; readonly content: ReactNode }[] = [
    { id: 'read', content: renderSlot('paper.workbench.read', {}, { fallback: readFallback }) },
    {
      id: 'experiment',
      content: renderSlot('paper.workbench.conversation', {}, {
        fallback: <p className={css.notice}>{t('paper.conversationUnavailable')}</p>,
      }),
    },
    { id: 'write', content: <LatexPanel {...props} /> },
    { id: 'version', content: <GitPanel {...props} /> },
    { id: 'draw', content: <ExcalidrawPanel {...props} /> },
  ]

  return (
    <div className={css.page}>
      <header className={css.header}>
        <h1 className={css.title}>{t('paper.workbench')}</h1>
        <nav className={css.stages} role="tablist" aria-label={t('paper.workbench')}>
          {STAGES.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`paper-workbench-tab-${item.id}`}
              aria-controls={`paper-workbench-${item.id}`}
              aria-selected={item.id === stage}
              className={css.stage}
              onClick={() => { setStage(item.id) }}
            >
              {t(item.label)}
            </button>
          ))}
        </nav>
      </header>
      <div className={css.body}>
        {panes.map(item => (
          <section
            key={item.id}
            id={`paper-workbench-${item.id}`}
            role="tabpanel"
            aria-labelledby={`paper-workbench-tab-${item.id}`}
            hidden={item.id !== stage}
            className={css.pane}
          >
            {item.content}
          </section>
        ))}
      </div>
    </div>
  )
}
