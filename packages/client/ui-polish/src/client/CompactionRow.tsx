// Automatic context-compaction threshold row in the General settings section:
// a select of pressure ratios at which the session's compaction backend
// compacts automatically (50–80%, or the harness default when unset). The
// value persists in the ui-polish settings document; the node half reads it
// per step.

import { useEffect, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import { COMPACTION_RATIO_FIELD, type PolishSettings } from '../background-settings.ts'
import type { createCompactionRowStore } from './settings-store.ts'
import css from './BackgroundRow.module.css'

/** Options offered: ratio × 100 as the select value; empty = harness default. */
const RATIO_OPTIONS: readonly string[] = ['', '50', '60', '70', '75', '80']

/** Injected business face: persist a ratio change. */
export interface CompactionRowInjected {
  /** Persist a ratio selection; null clears back to the harness default. */
  setRatio: (ratio: number | null) => void
}

/** Full component props: runtime share + locale seat + store + injected compaction face. */
export type CompactionRowProps =
  PropsRuntime<'settings.general.item'> & PropsLocale<'ui-polish'>
  & PropsStore<ReturnType<typeof createCompactionRowStore>> & CompactionRowInjected

/**
 * Render the automatic-compaction threshold row.
 * @param props - composed slot props.
 */
export function CompactionRow({ t, setRatio, useStore }: CompactionRowProps) {
  const currentRatio = useStore(s => s.ratio)
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<number | undefined>(undefined)
  const value = currentRatio === null ? '' : String(Math.round(currentRatio * 100))
  // The saved badge timer would update state after the host tore the row down.
  useEffect(() => () => { window.clearTimeout(savedTimer.current) }, [])

  const onChange = (next: string): void => {
    setRatio(next === '' ? null : Number(next) / 100)
    setSaved(true)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => { setSaved(false) }, 1500)
  }
  return (
    <div className={css.group}>
      <div className={css.title}>{t('compaction.title')}</div>
      <div className={css.row}>
        <select
          className={css.select}
          value={value}
          onChange={(event) => { onChange(event.target.value) }}
          aria-label={t('compaction.title')}
        >
          {RATIO_OPTIONS.map(option => (
            <option key={option} value={option}>
              {option === '' ? t('compaction.defaultOption') : `${option}%`}
            </option>
          ))}
        </select>
        {saved && <span className={css.saved}>{t('compaction.saved')}</span>}
      </div>
      <div className={css.hint}>{t('compaction.hint')}</div>
    </div>
  )
}

/** Type-only export so the plugin's inject face stays checkable. */
export type { PolishSettings }
export { COMPACTION_RATIO_FIELD }
