// Experiment panel HTTP client: typed fetch helpers for the /experiment/* routes.

import { panelGet, panelPost, panelUrl } from './panel-fetch.ts'

/** One experiment run as the panel lists it. */
export interface ExperimentRun {
  id: string
  command: string
  startedAt: number
  finishedAt?: number
  exitCode?: number | null
  status: 'running' | 'completed' | 'failed' | 'stopped'
  /** Whether the run's child is live in this host process; absent on list rows the host did not annotate. */
  live?: boolean
}

/** One artifact entry under a run's `artifacts/` directory. */
export interface ExperimentArtifact {
  path: string
  size: number
}

/** One bounded log tail plus whether its run is live. */
export interface ExperimentLog {
  text: string
  offset: number
  size: number
  live: boolean
}

/**
 * Call one JSON `/experiment` route.
 * @param path - route path.
 * @param cwd - workspace directory.
 * @param body - route-specific JSON fields.
 * @returns the parsed JSON payload.
 * @throws {Error} with the body `error` message when the response is not ok.
 */
async function experimentCall<T>(path: string, cwd: string, body: Record<string, unknown>): Promise<T> {
  return panelPost<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cwd, ...body }),
  }, 'experiment panel')
}

/** The fetch surface used by the experiment panel. */
export const experimentApi = {
  /**
   * List the workspace's runs, newest first.
   * @param cwd - workspace directory.
   * @returns the runs.
   */
  list: (cwd: string): Promise<{ runs: readonly ExperimentRun[] }> =>
    panelGet<{ runs: readonly ExperimentRun[] }>(panelUrl('/experiment/list', cwd), 'experiment panel'),
  /**
   * Start a command in the workspace.
   * @param cwd - workspace directory.
   * @param command - command line handed to the platform shell.
   * @returns the created run record.
   */
  start: (cwd: string, command: string): Promise<{ run: ExperimentRun }> =>
    experimentCall('/experiment/start', cwd, { command }),
  /**
   * Ask a live run to stop.
   * @param cwd - workspace directory.
   * @param id - run id.
   * @returns resolution after the signal was sent.
   */
  stop: (cwd: string, id: string): Promise<{ ok: true }> =>
    experimentCall('/experiment/stop', cwd, { id }),
  /**
   * Read a run's log tail.
   * @param cwd - workspace directory.
   * @param id - run id.
   * @param stream - `stdout` or `stderr`.
   * @returns the tail and whether the run is live.
   */
  log: (cwd: string, id: string, stream: 'stdout' | 'stderr'): Promise<ExperimentLog> =>
    panelGet(panelUrl('/experiment/log', cwd, { id, stream }), 'experiment panel'),
  /**
   * List a run's artifacts.
   * @param cwd - workspace directory.
   * @param id - run id.
   * @returns the artifact entries.
   */
  artifacts: (cwd: string, id: string): Promise<{ artifacts: readonly ExperimentArtifact[] }> =>
    panelGet(panelUrl('/experiment/artifacts', cwd, { id }), 'experiment panel'),
  /**
   * Build the URL that serves one artifact's bytes.
   * @param cwd - workspace directory.
   * @param id - run id.
   * @param path - run-relative artifact path.
   * @returns the artifact URL.
   */
  artifactUrl: (cwd: string, id: string, path: string): string =>
    panelUrl('/experiment/artifact', cwd, { id, path }),
}
