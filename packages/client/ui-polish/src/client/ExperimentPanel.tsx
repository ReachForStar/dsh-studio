// Experiment panel: the run registry of the "paper workbench" — start a
// command in the workspace, watch its stdout/stderr, and preview the files it
// produced under `experiments/<run-id>/artifacts/`. Runs follow the host
// convention served by the `/experiment` routes.

import { useCallback, useEffect, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the session/workspace slot hooks (useSession/useWorkspaces).
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import {
  experimentApi, type ExperimentArtifact, type ExperimentRun,
} from './experiment-client.ts'
import { workspacePathOf } from './panel-workspace.ts'
import css from './ExperimentPanel.module.css'

/** Full component props: conversation view share + the ui-polish locale seat. */
export type ExperimentPanelProps = PropsRuntime<'conversation.view'> & PropsLocale<'ui-polish'>

/** Status the panel displays; `unknown` marks a run whose host process is gone. */
type DisplayStatus = ExperimentRun['status'] | 'unknown'

/** Poll cadence while the panel is open. */
const POLL_MS = 2_000

/** Extensions the panel renders inline instead of naming. */
const IMAGE_PATH = /\.(?:png|jpe?g|gif|webp|svg)$/iu

/**
 * Render the experiment panel.
 * @param props - composed slot props.
 * @returns the panel.
 */
export function ExperimentPanel({ useSession, useWorkspaces, t }: ExperimentPanelProps) {
  const sessionId = useSession(s => s.sessionId)
  const workspaceItems = useWorkspaces(s => s.items)
  const cwd = workspacePathOf(sessionId, workspaceItems)

  const [runs, setRuns] = useState<readonly ExperimentRun[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [command, setCommand] = useState('')
  const [stream, setStream] = useState<'stdout' | 'stderr'>('stdout')
  const [logText, setLogText] = useState('')
  const [runLive, setRunLive] = useState(false)
  const [artifacts, setArtifacts] = useState<readonly ExperimentArtifact[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshRuns = useCallback(async (): Promise<void> => {
    if (cwd === undefined) {
      setRuns([])
      return
    }
    try {
      const answer = await experimentApi.list(cwd)
      setRuns(answer.runs)
      // Keep the user's choice while it exists; otherwise show the newest run.
      setSelectedId(current => current !== null && answer.runs.some(run => run.id === current)
        ? current
        : answer.runs[0]?.id ?? null)
    } catch (failure) {
      setError(t('experiment.loadFailed', { message: messageOf(failure) }))
    }
  }, [cwd, t])

  // List runs on workspace change and keep the status badges current.
  useEffect(() => {
    void refreshRuns()
    const timer = window.setInterval(() => { void refreshRuns() }, POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [cwd, refreshRuns])

  // Detail: log tail and artifacts of the selected run, polled while open.
  useEffect(() => {
    if (cwd === undefined || selectedId === null) {
      setLogText('')
      setArtifacts([])
      setRunLive(false)
      return undefined
    }
    let disposed = false
    const load = async (): Promise<void> => {
      try {
        const [log, files] = await Promise.all([
          experimentApi.log(cwd, selectedId, stream),
          experimentApi.artifacts(cwd, selectedId),
        ])
        /* v8 ignore next -- only a response landing after unmount takes this branch */
        if (disposed) return
        setLogText(log.text)
        setRunLive(log.live)
        setArtifacts(files.artifacts)
      } catch (failure) {
        /* v8 ignore next -- a rejection landing after unmount has no state to update */
        if (!disposed) setError(t('experiment.loadFailed', { message: messageOf(failure) }))
      }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, POLL_MS)
    return () => {
      disposed = true
      window.clearInterval(timer)
    }
  }, [cwd, selectedId, stream, t])

  const start = async (): Promise<void> => {
    // The submit button is disabled without a workspace, so `cwd` is defined here.
    const target = cwd as string
    const trimmed = command.trim()
    if (trimmed.length === 0) {
      setError(t('experiment.commandRequired'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const answer = await experimentApi.start(target, trimmed)
      setCommand('')
      setSelectedId(answer.run.id)
      await refreshRuns()
    } catch (failure) {
      setError(t('experiment.startFailed', { message: messageOf(failure) }))
    } finally {
      setBusy(false)
    }
  }

  const stop = async (): Promise<void> => {
    // The stop control renders only for a live selected run, so both are defined.
    const target = cwd as string
    const id = selectedId as string
    setBusy(true)
    setError(null)
    try {
      await experimentApi.stop(target, id)
      await refreshRuns()
    } catch (failure) {
      setError(t('experiment.stopFailed', { message: messageOf(failure) }))
    } finally {
      setBusy(false)
    }
  }

  const selected = cwd === undefined ? undefined : runs.find(run => run.id === selectedId)
  const displayStatus: DisplayStatus = selected === undefined || selected.status !== 'running'
    ? selected?.status ?? 'unknown'
    : runLive ? 'running' : 'unknown'

  return (
    <div className={css.panel}>
      <aside className={css.runs}>
        <header className={css.runsHead}>
          <span className={css.runsTitle}>{t('experiment.runs')}</span>
          <button type="button" className={css.linkButton} onClick={() => { void refreshRuns() }}>
            {t('experiment.refresh')}
          </button>
        </header>
        <form
          className={css.startForm}
          onSubmit={(event) => { event.preventDefault(); void start() }}
        >
          <input
            className={css.commandInput}
            value={command}
            placeholder={t('experiment.commandPlaceholder')}
            onChange={(event) => { setCommand(event.target.value) }}
            aria-label={t('experiment.command')}
          />
          <button type="submit" className={css.primaryButton} disabled={busy || cwd === undefined}>
            {t('experiment.run')}
          </button>
        </form>
        <p className={css.hint}>{t('experiment.hint')}</p>
        {cwd === undefined
          ? <p className={css.empty}>{t('experiment.noWorkspace')}</p>
          : runs.length === 0
            ? <p className={css.empty}>{t('experiment.empty')}</p>
            : (
              <ul className={css.runList}>
                {runs.map(run => (
                  <li key={run.id}>
                    <button
                      type="button"
                      className={run.id === selectedId ? css.runActive : css.run}
                      onClick={() => { setSelectedId(run.id) }}
                    >
                      <span className={css.runCommand}>{run.command}</span>
                      <span className={statusClass(statusShown(run))}>
                        {statusLabel(t, statusShown(run))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
      </aside>
      <section className={css.detail}>
        {selected === undefined
          ? <p className={css.empty}>{t('experiment.pickRun')}</p>
          : (
            <>
              <header className={css.detailHead}>
                <code className={css.command}>{selected.command}</code>
                <span className={statusClass(displayStatus)}>{statusLabel(t, displayStatus)}</span>
                {displayStatus === 'running'
                  ? (
                    <button type="button" className={css.linkButton} disabled={busy} onClick={() => { void stop() }}>
                      {t('experiment.stop')}
                    </button>
                  )
                  : null}
              </header>
              <div className={css.meta}>
                <span>{t('experiment.startedAt', { time: timeOf(selected.startedAt) })}</span>
                {selected.finishedAt === undefined
                  ? null
                  : <span>{t('experiment.finishedAt', { time: timeOf(selected.finishedAt) })}</span>}
                {typeof selected.exitCode === 'number'
                  ? <span>{t('experiment.exitCode', { code: String(selected.exitCode) })}</span>
                  : null}
              </div>
              <div className={css.logTabs}>
                {(['stdout', 'stderr'] as const).map(name => (
                  <button
                    key={name}
                    type="button"
                    className={name === stream ? css.logTabActive : css.logTab}
                    onClick={() => { setStream(name) }}
                  >
                    {t(name === 'stdout' ? 'experiment.stdout' : 'experiment.stderr')}
                  </button>
                ))}
              </div>
              <pre className={css.log}>{logText.length === 0 ? t('experiment.logEmpty') : logText}</pre>
              <h3 className={css.artifactsTitle}>{t('experiment.artifacts')}</h3>
              {artifacts.length === 0
                ? <p className={css.empty}>{t('experiment.artifactsEmpty')}</p>
                : (
                  <div className={css.artifacts}>
                    {artifacts.map(file => (
                      <figure key={file.path} className={css.artifact}>
                        {IMAGE_PATH.test(file.path) && cwd !== undefined
                          ? <img src={experimentApi.artifactUrl(cwd, selected.id, file.path)} alt={file.path} />
                          : null}
                        <figcaption>{file.path}</figcaption>
                      </figure>
                    ))}
                  </div>
                )}
            </>
          )}
        {error === null ? null : <p className={css.error}>{error}</p>}
      </section>
    </div>
  )
}

/**
 * Status a run row shows: a recorded running run whose child is gone is
 * unknown, never silently completed.
 * @param run - the run record as the host annotated it.
 * @returns the status to display.
 */
function statusShown(run: ExperimentRun): DisplayStatus {
  return run.status === 'running' && run.live === false ? 'unknown' : run.status
}

/**
 * Localized label for a displayed status.
 * @param t - locale-bound translate.
 * @param status - displayed status.
 * @returns the label.
 */
function statusLabel(
  t: (key: 'experiment.statusRunning' | 'experiment.statusCompleted' | 'experiment.statusFailed'
    | 'experiment.statusStopped' | 'experiment.statusUnknown') => string,
  status: DisplayStatus,
): string {
  switch (status) {
    case 'running': return t('experiment.statusRunning')
    case 'completed': return t('experiment.statusCompleted')
    case 'failed': return t('experiment.statusFailed')
    case 'stopped': return t('experiment.statusStopped')
    case 'unknown': return t('experiment.statusUnknown')
  }
}

/**
 * CSS class for a displayed status.
 * @param status - displayed status.
 * @returns the badge class (typed loosely because CSS modules are an index map).
 */
function statusClass(status: DisplayStatus): string | undefined {
  switch (status) {
    case 'running': return css.statusRunning
    case 'completed': return css.statusCompleted
    case 'failed': return css.statusFailed
    case 'stopped': return css.statusStopped
    case 'unknown': return css.statusUnknown
  }
}

/**
 * Format one epoch-millisecond instant for display.
 * @param value - epoch milliseconds.
 * @returns the locale date-time string.
 */
function timeOf(value: number): string {
  return new Date(value).toLocaleString()
}

/**
 * Message of a caught failure.
 * @param failure - the caught value.
 * @returns the message or its string form.
 */
function messageOf(failure: unknown): string {
  /* v8 ignore next -- the panel's own API wrapper rejects with Error objects */
  return failure instanceof Error ? failure.message : String(failure)
}
