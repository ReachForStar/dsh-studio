/** Experiment panel host service: the workspace `experiments/` convention, run
 * records, bounded log tails, artifact listing and path guards, plus one real
 * shell run proving the child, logs and exit status land on disk. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { access, mkdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import {
  createExperimentRunner, listArtifacts, listRuns, readArtifact, readLog, type ExperimentRunner,
} from '../src/experiment-service.ts'

let workspace: string
let runner: ExperimentRunner

beforeAll(async () => {
  workspace = await mkdtemp(`${tmpdir()}/dsh-experiment-svc-`)
  runner = createExperimentRunner()
})

afterAll(async () => {
  runner.dispose()
  await rm(workspace, { recursive: true, force: true })
})

/**
 * Wait until a run's record leaves `running`.
 * @param id - run id.
 * @param timeoutMs - deadline; the shell run is small and settles in milliseconds.
 * @returns the parsed record.
 */
async function settledRun(id: string, timeoutMs = 20_000): Promise<Record<string, unknown>> {
  const started = Date.now()
  for (;;) {
    const record = JSON.parse(await readFile(join(workspace, 'experiments', id, 'run.json'), 'utf8')) as Record<string, unknown>
    if (record.status !== 'running') return record
    if (Date.now() - started > timeoutMs) throw new Error(`run ${id} did not settle within ${timeoutMs}ms`)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

describe('experiment runner', () => {
  it('records a completed run with its streams and exit status', async () => {
    const run = await runner.start(workspace, 'printf run-ok')
    const record = await settledRun(run.id)
    expect(record.status).toBe('completed')
    expect(record.exitCode).toBe(0)
    expect(typeof record.finishedAt).toBe('number')
    expect(await readFile(join(workspace, 'experiments', run.id, 'stdout.log'), 'utf8')).toBe('run-ok')
  }, 30_000)

  it('records a non-zero exit as failed, never as completed', async () => {
    const run = await runner.start(workspace, 'sh -c "echo boom >&2; exit 3"')
    const record = await settledRun(run.id)
    expect(record.status).toBe('failed')
    expect(record.exitCode).toBe(3)
  }, 30_000)

  it('lists runs newest first and reports liveness only while the child runs', async () => {
    const run = await runner.start(workspace, 'sleep 30')
    expect(runner.has(workspace, run.id)).toBe(true)
    const listed = await listRuns(workspace)
    expect(listed[0]?.id).toBe(run.id)
    expect(runner.stop(workspace, run.id)).toBe(true)
    const record = await settledRun(run.id)
    expect(record.status).toBe('stopped')
    expect(runner.stop(workspace, run.id)).toBe(false)
    expect(runner.has(workspace, run.id)).toBe(false)
  }, 30_000)

  it('signals every live child on dispose', async () => {
    const local = createExperimentRunner()
    const run = await local.start(workspace, 'sleep 30')
    local.dispose()
    const record = await settledRun(run.id)
    expect(record.status).toBe('stopped')
  }, 30_000)
})

describe('experiment reads', () => {
  let runId: string

  beforeAll(async () => {
    const run = await runner.start(
      workspace,
      'mkdir -p "$DSH_EXPERIMENT_DIR/artifacts"; printf data > "$DSH_EXPERIMENT_DIR/artifacts/plot.png"; printf note > "$DSH_EXPERIMENT_DIR/artifacts/summary.txt"',
    )
    const record = await settledRun(run.id)
    expect(record.status).toBe('completed')
    runId = run.id
  }, 30_000)

  it('reads a bounded log tail from a byte offset', async () => {
    const whole = await readLog(workspace, runId, 'stdout')
    expect(whole.size).toBe(0)
    expect(whole.text).toBe('')
    const stderr = await readLog(workspace, runId, 'stderr')
    expect(stderr.offset).toBe(0)
    expect(stderr.size).toBe(0)
    // A log written after the run settles is readable from the same helper.
    await writeFile(join(workspace, 'experiments', runId, 'stdout.log'), 'first-second-third')
    const tail = await readLog(workspace, runId, 'stdout', 6)
    expect(tail.text).toBe('second-third')
    expect(tail.offset).toBe(18)
    expect(tail.size).toBe(18)
  })

  it('lists artifacts across nested directories and skips non-file entries', async () => {
    const artifactsDir = join(workspace, 'experiments', runId, 'artifacts')
    await mkdir(join(artifactsDir, 'nested'), { recursive: true })
    await writeFile(join(artifactsDir, 'nested', 'curve.svg'), '<svg/>')
    await writeFile(join(artifactsDir, 'log.bin'), 'binary')
    // A symlink is neither a directory nor a regular file entry.
    await symlink(join(artifactsDir, 'plot.png'), join(artifactsDir, 'link.png')).catch(() => undefined)
    const artifacts = await listArtifacts(workspace, runId)
    expect(artifacts.map(file => file.path)).toEqual(['log.bin', 'nested/curve.svg', 'plot.png', 'summary.txt'])
    expect(artifacts.find(file => file.path === 'plot.png')?.size).toBe(4)
  })

  it('serves an artifact with its extension mime type', async () => {
    const image = await readArtifact(workspace, runId, 'plot.png')
    expect(image.mime).toBe('image/png')
    expect(image.buffer.toString('utf8')).toBe('data')
    const text = await readArtifact(workspace, runId, 'summary.txt')
    expect(text.mime).toBe('text/plain; charset=utf-8')
    const unknown = await readArtifact(workspace, runId, 'log.bin')
    expect(unknown.mime).toBe('application/octet-stream')
  })

  it('rejects an artifact above the size cap', async () => {
    const huge = join(workspace, 'experiments', runId, 'artifacts', 'huge.bin')
    await writeFile(huge, '')
    await truncate(huge, 20 * 1024 * 1024 + 1)
    await expect(readArtifact(workspace, runId, 'huge.bin')).rejects.toThrow(/artifact too large/u)
  })

  it('rejects artifact paths that escape the run or the id shape', async () => {
    await expect(readArtifact(workspace, runId, '../run.json')).rejects.toThrow(/invalid artifact path/u)
    await expect(readArtifact(workspace, runId, 'missing.txt')).rejects.toThrow(/ENOENT/u)
    await expect(readArtifact(workspace, 'not-a-run', 'plot.png')).rejects.toThrow(/invalid run id/u)
    await expect(readLog(workspace, 'not-a-run', 'stdout')).rejects.toThrow(/invalid run id/u)
  })

  it('returns an empty list when the workspace has no experiments directory', async () => {
    const empty = await mkdtemp(`${tmpdir()}/dsh-experiment-empty-`)
    try {
      expect(await listRuns(empty)).toEqual([])
      expect(await listArtifacts(empty, '20260101-000000-aaaa')).toEqual([])
    } finally {
      await rm(empty, { recursive: true, force: true })
    }
  })

  it('requires the run directory to exist for a read', async () => {
    await mkdir(join(workspace, 'experiments', '20260101-000000-bbbb'))
    await expect(access(join(workspace, 'experiments', '20260101-000000-bbbb', 'stdout.log'))).rejects.toThrow(/ENOENT/u)
    expect(await readLog(workspace, '20260101-000000-bbbb', 'stdout')).toEqual({ text: '', offset: 0, size: 0 })
  })
})
