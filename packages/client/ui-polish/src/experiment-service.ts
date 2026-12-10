/**
 * Experiment panel host service: a run registry and a log/artifact surface over
 * one workspace convention. Each run lives in `<workspace>/experiments/<id>/`:
 * `run.json` records the command, timings, exit status and pid; `stdout.log`
 * and `stderr.log` capture the streams; `artifacts/` holds files the run
 * produced. Routes are mounted under `/experiment` by the plugin apply.
 *
 * The run command is spawned through the platform shell in the workspace
 * directory — the same authority the terminal panel already gives the user.
 * Logs are read as a bounded tail; artifacts are served only from the run's
 * `artifacts/` directory.
 */

import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join, relative, resolve, sep } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { GitCwdResolver } from './git-service.ts'
import { readJsonObject, respondError, writeJson } from './panel-http.ts'

/** Workspace-relative directory holding every run of that workspace. */
const RUNS_DIR = 'experiments'
/** Longest accepted command line. */
const MAX_COMMAND_LENGTH = 4_000
/** Bytes returned by one log tail read. */
const MAX_LOG_BYTES = 256 * 1024
/** Largest artifact the panel serves. */
const MAX_ARTIFACT_BYTES = 20 * 1024 * 1024
/** Runs returned by one listing. */
const MAX_RUNS = 100
/** Artifact entries returned by one listing. */
const MAX_ARTIFACTS = 200
/** Directory levels walked under `artifacts/`. */
const MAX_ARTIFACT_DEPTH = 4
/** Shape of a generated run id: `<date>-<time>-<4 hex>`. */
const RUN_ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{4}$/

/** Terminal or in-flight state of one experiment run. */
export type ExperimentStatus = 'running' | 'completed' | 'failed' | 'stopped'

/** Durable record of one experiment run, stored as the run's `run.json`. */
export interface ExperimentRun {
  readonly id: string
  readonly command: string
  readonly startedAt: number
  readonly finishedAt?: number
  readonly exitCode?: number | null
  readonly status: ExperimentStatus
}

/** One file under a run's `artifacts/` directory, as the panel lists it. */
export interface ExperimentArtifact {
  /** Run-relative path with forward slashes. */
  readonly path: string
  readonly size: number
}

/** One bounded log tail. */
export interface ExperimentLog {
  readonly text: string
  /** Byte offset just past the returned text. */
  readonly offset: number
  /** Total log size in bytes. */
  readonly size: number
}

/** Live-process face of the experiment service, owned by the plugin apply. */
export interface ExperimentRunner {
  /**
   * Create the run directory and spawn the command through the platform shell.
   * @param workspace - absolute workspace directory; the command runs here.
   * @param command - command line handed to the shell.
   * @returns the record written before the child started.
   */
  start(workspace: string, command: string): Promise<ExperimentRun>
  /**
   * Ask a live run to stop.
   * @param workspace - absolute workspace directory.
   * @param id - run id.
   * @returns whether a live child was signalled.
   */
  stop(workspace: string, id: string): boolean
  /**
   * Report whether a run's child is still live in this host process.
   * @param workspace - absolute workspace directory.
   * @param id - run id.
   * @returns true while the child runs.
   */
  has(workspace: string, id: string): boolean
  /** Signal every live child; the plugin calls this on teardown. */
  dispose(): void
}

/** In-process state of one started child. */
interface LiveRun {
  readonly child: ChildProcess
  readonly workspace: string
  readonly id: string
  readonly directory: string
  readonly command: string
  readonly startedAt: number
  stopping: boolean
  settled: boolean
}

/**
 * Create the experiment runner that owns this plugin fiber's live children.
 * @returns the runner face.
 */
export function createExperimentRunner(): ExperimentRunner {
  const live = new Map<string, LiveRun>()
  const keyOf = (workspace: string, id: string): string => `${workspace}\u0000${id}`

  const settle = async (
    run: LiveRun,
    status: ExperimentStatus,
    exitCode: number | null,
  ): Promise<void> => {
    run.settled = true
    live.delete(keyOf(run.workspace, run.id))
    const record: ExperimentRun = {
      id: run.id,
      command: run.command,
      startedAt: run.startedAt,
      finishedAt: Date.now(),
      exitCode,
      status,
    }
    await writeRunRecord(run.directory, record)
  }

  return {
    async start(workspace, command) {
      const id = newRunId()
      const directory = join(workspace, RUNS_DIR, id)
      await mkdir(join(directory, 'artifacts'), { recursive: true })
      const startedAt = Date.now()
      const record: ExperimentRun = { id, command, startedAt, status: 'running' }
      await writeRunRecord(directory, record)
      const child = spawn(command, {
        cwd: workspace,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        // The run writes its artifacts beside its record; the variable is the
        // only path the command needs to know.
        env: { ...process.env, DSH_EXPERIMENT_DIR: directory },
        // A detached group lets a stop signal reach the shell and its children;
        // Windows stops the tree through taskkill instead.
        detached: process.platform !== 'win32',
        windowsHide: true,
      })
      const run: LiveRun = {
        child, workspace, id, directory, command, startedAt, stopping: false, settled: false,
      }
      live.set(keyOf(workspace, id), run)
      child.stdout.pipe(createWriteStream(join(directory, 'stdout.log')))
      child.stderr.pipe(createWriteStream(join(directory, 'stderr.log')))
      // `close` always follows a spawn failure (`code` is then null), so the
      // error path needs no separate settlement.
      child.on('close', (code) => {
        const status: ExperimentStatus = run.stopping ? 'stopped' : code === 0 ? 'completed' : 'failed'
        void settle(run, status, code)
      })
      return record
    },
    stop(workspace, id) {
      const run = live.get(keyOf(workspace, id))
      if (run === undefined) return false
      run.stopping = true
      terminate(run.child)
      return true
    },
    has(workspace, id) {
      return live.has(keyOf(workspace, id))
    },
    dispose() {
      for (const run of live.values()) {
        run.stopping = true
        terminate(run.child)
      }
      live.clear()
    },
  }
}

/**
 * Write one run record atomically, so a concurrent list never reads a partial file.
 * @param directory - the run directory.
 * @param record - the record to persist.
 */
async function writeRunRecord(directory: string, record: ExperimentRun): Promise<void> {
  const target = join(directory, 'run.json')
  await writeFile(`${target}.tmp`, JSON.stringify(record, null, 2))
  await rename(`${target}.tmp`, target)
}

/**
 * Stop one spawned shell and its descendants.
 * @param child - the spawned child; a run is spawned as a POSIX process group.
 */
function terminate(child: ChildProcess): void {
  const pid = child.pid
  /* v8 ignore next -- a spawned child always carries a pid; the guard only satisfies the type. */
  if (pid === undefined) return
  /* v8 ignore next 4 -- the Windows kill path cannot run on the Linux test host; it mirrors the repository's taskkill teardown */
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch (error) {
    // ESRCH means the group already exited; any other failure to signal is real.
    /* v8 ignore next -- only an exit race between the liveness check and this signal can produce ESRCH */
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
  }
}

/**
 * Generate a sortable run id.
 * @returns `<date>-<time>-<4 hex>` in local time.
 */
function newRunId(): string {
  const now = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
    + `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${stamp}-${randomBytes(2).toString('hex')}`
}

/**
 * Resolve one run directory, rejecting an id outside the generated shape.
 * @param workspace - absolute workspace directory.
 * @param id - run id.
 * @returns the absolute run directory.
 * @throws when the id cannot name a generated run.
 */
function runDirectory(workspace: string, id: string): string {
  if (!RUN_ID_PATTERN.test(id)) throw new Error('experiment panel: invalid run id')
  return join(workspace, RUNS_DIR, id)
}

/**
 * Report whether a filesystem error means the path does not exist.
 * @param error - the caught value.
 * @returns true for ENOENT.
 */
function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

/**
 * Parse one `run.json` body, rejecting records the panel cannot trust.
 * @param text - file contents.
 * @returns the record, or undefined when a required field is absent or mistyped.
 */
function parseRun(text: string): ExperimentRun | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (_malformedRecord) {
    // A record written before this convention or truncated on disk is not a run.
    return undefined
  }
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !RUN_ID_PATTERN.test(record.id)) return undefined
  if (typeof record.command !== 'string' || typeof record.startedAt !== 'number') return undefined
  const status = record.status
  if (status !== 'running' && status !== 'completed' && status !== 'failed' && status !== 'stopped') return undefined
  const finishedAt = record.finishedAt
  const exitCode = record.exitCode
  return {
    id: record.id,
    command: record.command,
    startedAt: record.startedAt,
    ...(typeof finishedAt === 'number' ? { finishedAt } : {}),
    ...(typeof exitCode === 'number' || exitCode === null ? { exitCode } : {}),
    status,
  }
}

/**
 * List a workspace's runs, newest first.
 * @param workspace - absolute workspace directory.
 * @returns up to {@link MAX_RUNS} parsed records; a missing runs directory is empty.
 */
export async function listRuns(workspace: string): Promise<ExperimentRun[]> {
  let entries
  try {
    entries = await readdir(join(workspace, RUNS_DIR), { withFileTypes: true })
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
  const runs: ExperimentRun[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !RUN_ID_PATTERN.test(entry.name)) continue
    /* v8 ignore next -- a missing record between listing and reading only happens on concurrent deletion */
    const text = await readFile(join(workspace, RUNS_DIR, entry.name, 'run.json'), 'utf8').catch(() => '')
    const run = parseRun(text)
    if (run !== undefined) runs.push(run)
  }
  return runs.sort((a, b) => b.startedAt - a.startedAt).slice(0, MAX_RUNS)
}

/**
 * Read a bounded tail of one run's log.
 * @param workspace - absolute workspace directory.
 * @param id - run id.
 * @param stream - `stdout` or `stderr`.
 * @param offset - byte offset to read from; omit for the last {@link MAX_LOG_BYTES} bytes.
 * @returns the text, the offset just past it, and the full file size.
 */
export async function readLog(
  workspace: string,
  id: string,
  stream: 'stdout' | 'stderr',
  offset?: number,
): Promise<ExperimentLog> {
  const file = join(runDirectory(workspace, id), stream === 'stdout' ? 'stdout.log' : 'stderr.log')
  let size: number
  try {
    size = (await stat(file)).size
  } catch (error) {
    if (isMissing(error)) return { text: '', offset: 0, size: 0 }
    /* v8 ignore next -- a permission or I/O failure on the log file is the only other stat failure */
    throw error
  }
  const start = offset === undefined ? Math.max(0, size - MAX_LOG_BYTES) : Math.min(Math.max(0, offset), size)
  const length = Math.min(MAX_LOG_BYTES, size - start)
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(length)
    await handle.read(buffer, 0, length, start)
    return { text: buffer.toString('utf8'), offset: start + length, size }
  } finally {
    await handle.close()
  }
}

/**
 * List the files under one run's `artifacts/` directory.
 * @param workspace - absolute workspace directory.
 * @param id - run id.
 * @returns up to {@link MAX_ARTIFACTS} entries sorted by path.
 */
export async function listArtifacts(workspace: string, id: string): Promise<ExperimentArtifact[]> {
  const root = join(runDirectory(workspace, id), 'artifacts')
  const found: ExperimentArtifact[] = []
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_ARTIFACT_DEPTH) return
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch (error) {
      if (isMissing(error)) return
      /* v8 ignore next -- a permission or I/O failure on the directory is the only other readdir failure */
      throw error
    }
    for (const entry of entries) {
      if (found.length >= MAX_ARTIFACTS) return
      const absolute = join(directory, entry.name)
      if (entry.isDirectory()) {
        await walk(absolute, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      found.push({
        path: relative(root, absolute).split(sep).join('/'),
        size: (await stat(absolute)).size,
      })
    }
  }
  await walk(root, 0)
  return found.sort((a, b) => a.path.localeCompare(b.path))
}

/** Content type served for an artifact extension. */
const ARTIFACT_MIME: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
}

/**
 * Read one artifact's bytes.
 * @param workspace - absolute workspace directory.
 * @param id - run id.
 * @param path - run-relative path under `artifacts/`.
 * @returns the bytes and the content type derived from the extension.
 * @throws when the path escapes the run, the file is missing, or it exceeds {@link MAX_ARTIFACT_BYTES}.
 */
export async function readArtifact(
  workspace: string,
  id: string,
  path: string,
): Promise<{ buffer: Buffer; mime: string }> {
  if (path.length === 0 || path.includes('..') || path.startsWith('/') || path.includes('\\')) {
    throw new Error('experiment panel: invalid artifact path')
  }
  const root = resolve(join(runDirectory(workspace, id), 'artifacts'))
  const absolute = resolve(join(root, path))
  /* v8 ignore next -- the `..`, absolute and backslash guards above leave no input that resolves outside the run */
  if (!absolute.startsWith(root + sep)) throw new Error('experiment panel: artifact path escapes the run')
  const info = await stat(absolute)
  if (info.size > MAX_ARTIFACT_BYTES) throw new Error('experiment panel: artifact too large')
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  return { buffer: await readFile(absolute), mime: ARTIFACT_MIME[extension] ?? 'application/octet-stream' }
}

/**
 * Read one required string field from a JSON body.
 * @param body - parsed request body.
 * @param key - field name.
 * @returns the field value.
 * @throws when the field is absent or empty.
 */
function bodyString(body: Record<string, unknown>, key: string): string {
  const value = body[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`experiment panel: ${key} must be a non-empty string`)
  }
  return value
}

/**
 * Handle one `/experiment` request.
 * @param runner - the plugin fiber's live-run registry.
 * @param resolveCwd - workspace-path resolver (see {@link GitCwdResolver}).
 * @param req - incoming HTTP request.
 * @param res - server response.
 */
export async function handleExperimentRequest(
  runner: ExperimentRunner,
  resolveCwd: GitCwdResolver,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://experiment-panel')
  const path = url.pathname
  const method = req.method ?? 'GET'
  try {
    if (method === 'GET' && path === '/experiment/list') {
      const workspace = resolveCwd(url.searchParams.get('cwd') ?? '')
      const runs = await listRuns(workspace)
      writeJson(res, 200, { runs: runs.map(run => ({ ...run, live: runner.has(workspace, run.id) })) })
      return
    }

    if (method === 'GET' && path === '/experiment/log') {
      const workspace = resolveCwd(url.searchParams.get('cwd') ?? '')
      const id = url.searchParams.get('id') ?? ''
      const stream = url.searchParams.get('stream') === 'stderr' ? 'stderr' : 'stdout'
      const offsetText = url.searchParams.get('offset')
      const offset = offsetText === null ? undefined : Number(offsetText)
      if (offset !== undefined && !Number.isFinite(offset)) throw new Error('experiment panel: invalid offset')
      const log = await readLog(workspace, id, stream, offset)
      writeJson(res, 200, { ...log, live: runner.has(workspace, id) })
      return
    }

    if (method === 'GET' && path === '/experiment/artifacts') {
      const workspace = resolveCwd(url.searchParams.get('cwd') ?? '')
      const id = url.searchParams.get('id') ?? ''
      writeJson(res, 200, { artifacts: await listArtifacts(workspace, id) })
      return
    }

    if (method === 'GET' && path === '/experiment/artifact') {
      const workspace = resolveCwd(url.searchParams.get('cwd') ?? '')
      const id = url.searchParams.get('id') ?? ''
      const artifactPath = url.searchParams.get('path') ?? ''
      const { buffer, mime } = await readArtifact(workspace, id, artifactPath)
      res.writeHead(200, { 'content-type': mime, 'content-length': String(buffer.length) })
      res.end(buffer)
      return
    }

    if (method === 'POST' && path === '/experiment/start') {
      const body = await readJsonObject(req, 'experiment panel')
      const workspace = resolveCwd(bodyString(body, 'cwd'))
      const command = bodyString(body, 'command').trim()
      if (command.length === 0) throw new Error('experiment panel: command must be non-empty')
      if (command.length > MAX_COMMAND_LENGTH) throw new Error('experiment panel: command is too long')
      writeJson(res, 200, { run: await runner.start(workspace, command) })
      return
    }

    if (method === 'POST' && path === '/experiment/stop') {
      const body = await readJsonObject(req, 'experiment panel')
      const workspace = resolveCwd(bodyString(body, 'cwd'))
      const id = bodyString(body, 'id')
      if (!runner.stop(workspace, id)) throw new Error('experiment panel: run is not live')
      writeJson(res, 200, { ok: true })
      return
    }

    writeJson(res, 404, { error: 'experiment panel: unknown route' })
  } catch (error) {
    respondError(res, error)
  }
}
