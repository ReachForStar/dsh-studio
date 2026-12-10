// Paper workbench shell: one conversation tab that carries a paper through
// its three stages — read in the right Sidebar's paper reader, run experiments
// from this panel, and write in the LaTeX panel. The reading stage delegates
// to the right Sidebar (owned by another plugin via its public tab kind);
// writing reuses this package's LatexPanel in place.

import { useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the session/workspace slot hooks the stage bodies read.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { ExperimentPanel } from './ExperimentPanel.tsx'
import { LatexPanel } from './LatexPanel.tsx'
import css from './PaperWorkbench.module.css'

/** One stage of the workbench. */
type Stage = 'read' | 'experiment' | 'write'

/** Stage labels in workbench order. */
const STAGES: readonly { readonly id: Stage; readonly label: 'paper.read' | 'paper.experiment' | 'paper.write' }[] = [
  { id: 'read', label: 'paper.read' },
  { id: 'experiment', label: 'paper.experiment' },
  { id: 'write', label: 'paper.write' },
]

/** Full component props: conversation view share, locale, and the reader opener. */
export type PaperWorkbenchPanelProps = PropsRuntime<'conversation.view'>
  & PropsLocale<'ui-polish'>
  & {
    /**
     * Open the right Sidebar's paper reader tab.
     * @returns false when this deployment does not mount a paper reader.
     */
    openPaperReader: () => boolean
  }

/**
 * Render the paper workbench shell.
 * @param props - composed slot props and the reader opener.
 * @returns the workbench tab.
 */
export function PaperWorkbenchPanel({ openPaperReader, ...props }: PaperWorkbenchPanelProps) {
  const [stage, setStage] = useState<Stage>('read')
  const [readerUnavailable, setReaderUnavailable] = useState(false)
  const t = props.t

  return (
    <div className={css.workbench}>
      <nav className={css.stages} aria-label={t('paper.tab')}>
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
      <div className={css.body}>
        {stage === 'read'
          ? (
            <section className={css.reader}>
              <h2>{t('paper.readTitle')}</h2>
              <p>{t('paper.readBody')}</p>
              <button
                type="button"
                className={css.openReader}
                onClick={() => { setReaderUnavailable(!openPaperReader()) }}
              >
                {t('paper.openReader')}
              </button>
              {readerUnavailable ? <p className={css.notice}>{t('paper.readerUnavailable')}</p> : null}
            </section>
          )
          : null}
        {stage === 'experiment' ? <ExperimentPanel {...props} /> : null}
        {stage === 'write' ? <LatexPanel {...props} /> : null}
      </div>
    </div>
  )
}
