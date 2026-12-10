// Paper workbench global panel: the first-class entry that carries a paper
// through reading, experimentation (the harness conversation itself), writing,
// and version control. It occupies the root-scoped `main` slot beside the
// Plugins page; the session-scoped stage bodies are reused in place, and the
// session-only stages hand control back to the Conversation.

import { useCallback, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the layout panel selection face (ctx.layout.selectPanel).
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the sidebar-right navigation face (ctx.sidebarRight.openTab).
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
// Type-only: pulls the workspace-session slot hooks (useSession/useWorkspaces).
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { GitPanel } from './GitPanel.tsx'
import { LatexPanel } from './LatexPanel.tsx'
import css from './PaperWorkbenchPage.module.css'

/** One stage of the workbench. */
type Stage = 'read' | 'experiment' | 'write' | 'version'

/** Stage labels in workbench order. */
const STAGES: readonly {
  readonly id: Stage
  readonly label: 'paper.read' | 'paper.experiment' | 'paper.write' | 'paper.version'
}[] = [
  { id: 'read', label: 'paper.read' },
  { id: 'experiment', label: 'paper.experiment' },
  { id: 'write', label: 'paper.write' },
  { id: 'version', label: 'paper.version' },
]

/** Callbacks the page uses to reach the session-only surfaces. */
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

/** Props: the `main` slot share, the ui-polish copy seat, and the injected navigation. */
export type PaperWorkbenchPageProps = PropsRuntime<'main'>
  & PropsLocale<'ui-polish'>
  & PaperWorkbenchPageInjected

/**
 * Render the paper workbench global panel.
 * @param props - composed slot props and the injected navigation helpers.
 * @returns the workbench page.
 */
export function PaperWorkbenchPage(props: PaperWorkbenchPageProps) {
  const { showConversation, openPaperReader, t } = props
  const [stage, setStage] = useState<Stage>('read')
  const [unavailable, setUnavailable] = useState(false)

  const openReader = useCallback((): void => {
    showConversation()
    setUnavailable(!openPaperReader())
  }, [showConversation, openPaperReader])

  return (
    <div className={css.page}>
      <header className={css.header}>
        <h1 className={css.title}>{t('paper.workbench')}</h1>
        <nav className={css.stages} aria-label={t('paper.workbench')}>
          {STAGES.map(item => (
            <button
              key={item.id}
              type="button"
              className={item.id === stage ? css.stageActive : css.stage}
              onClick={() => { setStage(item.id) }}
            >
              {t(item.label)}
            </button>
          ))}
        </nav>
      </header>
      <div className={css.body}>
        {stage === 'read'
          ? (
            <section className={css.intro}>
              <h2>{t('paper.readTitle')}</h2>
              <p>{t('paper.readBody')}</p>
              <button type="button" className={css.primary} onClick={openReader}>
                {t('paper.openReader')}
              </button>
              {unavailable ? <p className={css.notice}>{t('paper.readerUnavailable')}</p> : null}
            </section>
          )
          : null}
        {stage === 'experiment'
          ? (
            <section className={css.intro}>
              <h2>{t('paper.experimentTitle')}</h2>
              <p>{t('paper.experimentBody')}</p>
              <button type="button" className={css.primary} onClick={() => { showConversation() }}>
                {t('paper.openConversation')}
              </button>
            </section>
          )
          : null}
        {stage === 'write' ? <LatexPanel {...props} /> : null}
        {stage === 'version' ? <GitPanel {...props} /> : null}
      </div>
    </div>
  )
}
