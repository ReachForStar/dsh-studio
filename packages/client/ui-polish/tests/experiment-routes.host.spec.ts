/** Experiment panel routes: start/list/log/artifacts/artifact/stop over the
 * `/experiment` prefix, including every validation failure and the unknown
 * route. One handler double records what the route wrote. */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createExperimentRunner, handleExperimentRequest } from '../src/experiment-service.ts'
import { workspaceCwdResolver } from '../src/git-service.ts'

let workspaces: string[] = []

afterEach(async () => {
  for (const workspace of workspaces) await rm(workspace, { recursive: true, force: true })
  workspaces = []
})

/**
 * Create an isolated workspace and its resolver.
 * @returns the workspace path and the resolver that accepts it.
 */
async function workspace(): Promise<{ path: string; resolve: ReturnType<typeof workspaceCwdResolver> }> {
  const path = await mkdtemp(join(tmpdir(), 'dsh-experiment-routes-'))
  workspaces.push(path)
  return { path, resolve: workspaceCwdResolver([path], path) }
}

/**
 * Build a request double; a JSON body is consumed from the stream.
 * @param url - request URL.
 * @param method - HTTP method.
 * @param body - optional JSON body.
 * @returns the request double.
 */
function request(url: string, method: string, body?: unknown): IncomingMessage {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  return Object.assign(stream, { url, method, headers: {} }) as unknown as IncomingMessage
}

/**
 * Build a response double capturing status, headers and body.
 * @returns the response double plus its recorded body.
 */
function response(): {
  res: ServerResponse
  status: () => number
  body: () => string
  headers: () => Record<string, string>
  json: () => Record<string, unknown>
} {
  let status = 0
  let payload = ''
  let headerMap: Record<string, string> = {}
  const res = {
    writeHead(code: number, headers: Record<string, string> = {}) { status = code; headerMap = headers },
    end(chunk?: string | Uint8Array) { if (chunk !== undefined) payload += Buffer.from(chunk).toString() },
    get headersSent() { return status > 0 },
    get writableEnded() { return true },
  } as unknown as ServerResponse
  return {
    res,
    status: () => status,
    body: () => payload,
    headers: () => headerMap,
    json: () => JSON.parse(payload) as Record<string, unknown>,
  }
}

/**
 * Send one request through the route handler.
 * @param runner - the runner face.
 * @param resolve - the workspace resolver.
 * @param url - request URL.
 * @param method - HTTP method.
 * @param body - optional JSON body.
 * @returns the recorded response.
 */
async function call(
  runner: ReturnType<typeof createExperimentRunner>,
  resolve: ReturnType<typeof workspaceCwdResolver>,
  url: string,
  method: string,
  body?: unknown,
): Promise<{ status: number; body: string; headers: Record<string, string>; json: () => Record<string, unknown> }> {
  const double = response()
  await handleExperimentRequest(runner, resolve, request(url, method, body), double.res)
  return { status: double.status(), body: double.body(), headers: double.headers(), json: double.json }
}

/**
 * Poll until a run record leaves `running`.
 * @param workspacePath - workspace directory.
 * @param id - run id.
 * @returns the parsed record.
 */
async function settled(workspacePath: string, id: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const raw = await readFile(join(workspacePath, 'experiments', id, 'run.json'), 'utf8').catch(() => '')
    if (raw.length > 0) {
      const record = JSON.parse(raw) as Record<string, unknown>
      if (record.status !== 'running') return record
    }
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  throw new Error('run did not settle')
}

describe('experiment routes', () => {
  it('starts a run, lists it, reads logs and artifacts, and stops a live run', async () => {
    const runner = createExperimentRunner()
    const { path, resolve } = await workspace()
    try {
      const started = await call(runner, resolve, '/experiment/start', 'POST', {
        cwd: path,
        command: 'mkdir -p "$DSH_EXPERIMENT_DIR/artifacts"; printf hello; printf oops >&2; printf x > "$DSH_EXPERIMENT_DIR/artifacts/plot.png"',
      })
      expect(started.status).toBe(200)
      const record = started.json().run as { id: string }
      expect(await settled(path, record.id)).toMatchObject({ status: 'completed', exitCode: 0 })

      const listed = await call(runner, resolve, `/experiment/list?cwd=${encodeURIComponent(path)}`, 'GET')
      expect(listed.status).toBe(200)
      const runs = listed.json().runs as { id: string; live: boolean; status: string }[]
      expect(runs[0]).toMatchObject({ id: record.id, status: 'completed', live: false })

      const stdout = await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=${record.id}`, 'GET')
      expect(stdout.status).toBe(200)
      expect(stdout.json()).toMatchObject({ text: 'hello', offset: 5, size: 5, live: false })

      const stderr = await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=${record.id}&stream=stderr`, 'GET')
      expect(stderr.json().text).toBe('oops')

      const fromOffset = await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=${record.id}&offset=2`, 'GET')
      expect(fromOffset.json().text).toBe('llo')

      const artifacts = await call(runner, resolve, `/experiment/artifacts?cwd=${encodeURIComponent(path)}&id=${record.id}`, 'GET')
      expect(artifacts.json().artifacts).toEqual([{ path: 'plot.png', size: 1 }])

      const artifact = await call(runner, resolve, `/experiment/artifact?cwd=${encodeURIComponent(path)}&id=${record.id}&path=plot.png`, 'GET')
      expect(artifact.status).toBe(200)
      expect(artifact.headers['content-type']).toBe('image/png')
      expect(artifact.body).toBe('x')

      const unknownArtifact = await call(runner, resolve, `/experiment/artifact?cwd=${encodeURIComponent(path)}&id=${record.id}&path=other.bin`, 'GET')
      expect(unknownArtifact.status).toBe(500)
      expect(unknownArtifact.json().error).toMatch(/ENOENT/u)

      const live = await call(runner, resolve, '/experiment/start', 'POST', { cwd: path, command: 'sleep 30' })
      const liveId = (live.json().run as { id: string }).id
      const listLive = await call(runner, resolve, `/experiment/list?cwd=${encodeURIComponent(path)}`, 'GET')
      expect((listLive.json().runs as { id: string; live: boolean }[]).find(run => run.id === liveId)?.live).toBe(true)

      const stopped = await call(runner, resolve, '/experiment/stop', 'POST', { cwd: path, id: liveId })
      expect(stopped.status).toBe(200)
      expect(await settled(path, liveId)).toMatchObject({ status: 'stopped' })

      const stopAgain = await call(runner, resolve, '/experiment/stop', 'POST', { cwd: path, id: liveId })
      expect(stopAgain.status).toBe(500)
      expect(stopAgain.json().error).toMatch(/not live/u)
    } finally {
      runner.dispose()
    }
  }, 60_000)

  it('rejects malformed requests with actionable errors', async () => {
    const runner = createExperimentRunner()
    const { path, resolve } = await workspace()
    try {
      const emptyCommand = await call(runner, resolve, '/experiment/start', 'POST', { cwd: path, command: '   ' })
      expect(emptyCommand.status).toBe(500)
      expect(emptyCommand.json().error).toMatch(/command must be non-empty/u)

      const missingCommand = await call(runner, resolve, '/experiment/start', 'POST', { cwd: path })
      expect(missingCommand.json().error).toMatch(/command must be a non-empty string/u)

      const longCommand = await call(runner, resolve, '/experiment/start', 'POST', { cwd: path, command: 'x'.repeat(4_001) })
      expect(longCommand.json().error).toMatch(/too long/u)

      const badOffset = await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa&offset=abc`, 'GET')
      expect(badOffset.json().error).toMatch(/invalid offset/u)

      const badId = await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=../x`, 'GET')
      expect(badId.json().error).toMatch(/invalid run id/u)

      const escaped = await call(runner, resolve, `/experiment/artifact?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa&path=../run.json`, 'GET')
      expect(escaped.json().error).toMatch(/invalid artifact path/u)

      const missingPath = await call(runner, resolve, `/experiment/artifact?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa`, 'GET')
      expect(missingPath.json().error).toMatch(/invalid artifact path/u)

      const unknown = await call(runner, resolve, '/experiment/nothing', 'GET')
      expect(unknown.status).toBe(404)
      expect(unknown.json().error).toMatch(/unknown route/u)

      const wrongMethod = await call(runner, resolve, '/experiment/list', 'POST', { cwd: path })
      expect(wrongMethod.status).toBe(404)
    } finally {
      runner.dispose()
    }
  }, 30_000)

  it('skips unreadable run records and non-run entries in the listing', async () => {
    const runner = createExperimentRunner()
    const { path, resolve } = await workspace()
    try {
      const experiments = join(path, 'experiments')
      await mkdir(join(experiments, '20260101-000000-aaaa'), { recursive: true })
      await writeFile(join(experiments, '20260101-000000-aaaa', 'run.json'), '{not json')
      await mkdir(join(experiments, 'not-a-run'), { recursive: true })
      await writeFile(join(experiments, 'README'), 'not a run')
      await mkdir(join(experiments, '20260101-000000-bbbb'), { recursive: true })
      await writeFile(join(experiments, '20260101-000000-bbbb', 'run.json'), JSON.stringify({ id: 'wrong', command: 'x', startedAt: 1, status: 'completed' }))
      await mkdir(join(experiments, '20260101-000000-cccc'), { recursive: true })
      await writeFile(join(experiments, '20260101-000000-cccc', 'run.json'), '"just a string"')
      await mkdir(join(experiments, '20260101-000000-dddd'), { recursive: true })
      await writeFile(join(experiments, '20260101-000000-dddd', 'run.json'), JSON.stringify({ id: '20260101-000000-dddd', startedAt: 1, status: 'completed' }))
      await mkdir(join(experiments, '20260101-000000-eeee'), { recursive: true })
      await writeFile(join(experiments, '20260101-000000-eeee', 'run.json'), JSON.stringify({ id: '20260101-000000-eeee', command: 'x', startedAt: 1, status: 'bogus' }))
      await mkdir(join(experiments, '20260101-000000-ffff'), { recursive: true })
      // The record file is missing entirely.
      const listed = await call(runner, resolve, `/experiment/list?cwd=${encodeURIComponent(path)}`, 'GET')
      expect(listed.json().runs).toEqual([])
    } finally {
      runner.dispose()
    }
  })

  it('tolerates a request without a URL or method', async () => {
    const runner = createExperimentRunner()
    const { resolve } = await workspace()
    try {
      const double = response()
      const bare = Object.assign(Readable.from([]), { headers: {} }) as unknown as IncomingMessage
      await handleExperimentRequest(runner, resolve, bare, double.res)
      expect(double.status()).toBe(404)

      // A missing cwd falls back through the resolver; missing ids and paths
      // reach the validators instead of throwing.
      expect((await call(runner, resolve, '/experiment/list', 'GET')).status).toBe(200)
      expect((await call(runner, resolve, '/experiment/log', 'GET')).json().error).toMatch(/invalid run id/u)
      expect((await call(runner, resolve, '/experiment/artifacts', 'GET')).json().error).toMatch(/invalid run id/u)
      expect((await call(runner, resolve, '/experiment/artifact', 'GET')).json().error).toMatch(/invalid artifact path/u)
    } finally {
      runner.dispose()
    }
  })

  it('surfaces non-missing filesystem failures instead of reporting empty data', async () => {
    const runner = createExperimentRunner()
    const { path, resolve } = await workspace()
    try {
      // `experiments` is a file, so every readdir/stat below fails with ENOTDIR.
      await writeFile(join(path, 'experiments'), 'not a directory')
      expect((await call(runner, resolve, `/experiment/list?cwd=${encodeURIComponent(path)}`, 'GET')).json().error).toMatch(/ENOTDIR/u)
      expect((await call(runner, resolve, `/experiment/log?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa`, 'GET')).json().error).toMatch(/ENOTDIR/u)
      expect((await call(runner, resolve, `/experiment/artifacts?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa`, 'GET')).json().error).toMatch(/ENOTDIR/u)
    } finally {
      runner.dispose()
    }
  })

  it('bounds the artifact listing by depth and count', async () => {
    const runner = createExperimentRunner()
    const { path, resolve } = await workspace()
    try {
      const artifacts = join(path, 'experiments', '20260101-000000-aaaa', 'artifacts')
      // A tree deeper than the depth bound contributes nothing.
      await mkdir(join(artifacts, 'a', 'b', 'c', 'd', 'e'), { recursive: true })
      await writeFile(join(artifacts, 'a', 'b', 'c', 'd', 'e', 'deep.txt'), 'x')
      // More files than the count bound stop at the cap.
      for (let index = 0; index < 205; index += 1) {
        await writeFile(join(artifacts, `f${String(index).padStart(3, '0')}.txt`), 'x')
      }
      const listed = await call(runner, resolve, `/experiment/artifacts?cwd=${encodeURIComponent(path)}&id=20260101-000000-aaaa`, 'GET')
      const files = listed.json().artifacts as { path: string }[]
      expect(files).toHaveLength(200)
      expect(files.some(file => file.path === 'a/b/c/d/e/deep.txt')).toBe(false)
    } finally {
      runner.dispose()
    }
  }, 30_000)
})
