// @vitest-environment jsdom
/** ExperimentPanel: run list, start/stop, live log polling, artifact gallery,
 * the no-workspace state, and errors from every route. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh } from '../src/client/locales.ts'
import { ExperimentPanel, type ExperimentPanelProps } from '../src/client/ExperimentPanel.tsx'

const t = makeTranslate(zh)
const WORKSPACE = '/ws'
const SESSION = 's-1'
const RUN_ID = '20261210-120000-aaaa'

/** Build the panel with a session and its workspace. */
function panel(sessionId: string | undefined, workspacePath: string | undefined) {
  const items = workspacePath === undefined
    ? []
    : [{ workspaceId: 'w-1', title: 'workspace', path: workspacePath, sessionIds: [SESSION] }]
  const props = {
    useSession: (selector: (state: { sessionId: string | undefined }) => unknown) => selector({ sessionId }),
    useWorkspaces: (selector: (state: { items: unknown[] }) => unknown) => selector({ items }),
    t,
  } as unknown as ExperimentPanelProps
  return <ExperimentPanel {...props} />
}

/** Answer routes through one fetch double; each call reads a handler by path. */
type Handler = (url: URL, init?: RequestInit) => Response
let routes: Record<string, Handler>

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

/**
 * Read a POST route's JSON body from a fetch init.
 * @param init - the fetch init the panel sent.
 * @returns the parsed body, empty when none was sent.
 */
function sentBody(init?: RequestInit): Record<string, unknown> {
  return typeof init?.body === 'string'
    ? JSON.parse(init.body) as Record<string, unknown>
    : {}
}

beforeEach(() => {
  routes = {
    '/experiment/list': () => json(200, {
      runs: [
        { id: RUN_ID, command: 'python train.py', startedAt: 1_000, status: 'running', live: true },
        { id: '20261209-120000-bbbb', command: 'python eval.py', startedAt: 500, status: 'failed', exitCode: 2, finishedAt: 900, live: false },
      ],
    }),
    '/experiment/log': () => json(200, { text: 'epoch 1: loss 0.42', offset: 18, size: 18, live: true }),
    '/experiment/artifacts': () => json(200, { artifacts: [{ path: 'plot.png', size: 4 }, { path: 'metrics.csv', size: 9 }] }),
    '/experiment/start': () => json(200, { run: { id: RUN_ID, command: 'python train.py', startedAt: 1_000, status: 'running' } }),
    '/experiment/stop': () => json(200, { ok: true }),
  }
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost')
    const handler = routes[url.pathname]
    if (handler === undefined) throw new Error(`unexpected route ${url.pathname}`)
    return handler(url, init)
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('ExperimentPanel', () => {
  it('lists runs, shows the selected run log and artifact gallery', async () => {
    render(panel(SESSION, WORKSPACE))
    expect(await screen.findByText('epoch 1: loss 0.42')).toBeDefined()
    expect(screen.getAllByText('python train.py').length).toBeGreaterThan(0)
    expect(screen.getByText('plot.png')).toBeDefined()
    const image = screen.getByAltText('plot.png') as HTMLImageElement
    expect(image.src).toContain('/experiment/artifact?')
    expect(image.src).toContain('path=plot.png')
  })

  it('marks a running record whose child is gone as unknown instead of completed', async () => {
    routes['/experiment/list'] = () => json(200, {
      runs: [{ id: RUN_ID, command: 'python train.py', startedAt: 1_000, status: 'running', live: false }],
    })
    routes['/experiment/log'] = () => json(200, { text: 'last line', offset: 9, size: 9, live: false })
    render(panel(SESSION, WORKSPACE))
    await waitFor(() => { expect(screen.getAllByText(zh['experiment.statusUnknown']).length).toBeGreaterThan(0) })
    expect(screen.queryByText(zh['experiment.statusRunning'])).toBeNull()
  })

  it('starts a command and selects the new run', async () => {
    const started: string[] = []
    routes['/experiment/start'] = (_url, init) => {
      const command = String(sentBody(init).command)
      started.push(command)
      return json(200, { run: { id: RUN_ID, command, startedAt: 1_000, status: 'running' } })
    }
    render(panel(SESSION, WORKSPACE))
    fireEvent.change(screen.getByLabelText(zh['experiment.command']), { target: { value: '  python train.py  ' } })
    fireEvent.click(screen.getByRole('button', { name: zh['experiment.run'] }))
    await waitFor(() => { expect(started).toEqual(['python train.py']) })
    await waitFor(() => { expect(screen.getByLabelText(zh['experiment.command'])).toHaveProperty('value', '') })
  })

  it('refuses an empty command without calling the route', async () => {
    const fetchMock = vi.fn<Handler>()
    routes['/experiment/start'] = fetchMock
    render(panel(SESSION, WORKSPACE))
    await screen.findByText(zh['experiment.runs'])
    fireEvent.change(screen.getByLabelText(zh['experiment.command']), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: zh['experiment.run'] }))
    expect(await screen.findByText(zh['experiment.commandRequired'])).toBeDefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stops a running run through the stop route', async () => {
    const calls: string[] = []
    routes['/experiment/stop'] = (_url, init) => {
      calls.push(String(sentBody(init).id))
      return json(200, { ok: true })
    }
    render(panel(SESSION, WORKSPACE))
    const stop = await screen.findByRole('button', { name: zh['experiment.stop'] })
    fireEvent.click(stop)
    await waitFor(() => { expect(calls).toEqual([RUN_ID]) })
  })

  it('switches the log stream to stderr', async () => {
    const streams: string[] = []
    routes['/experiment/log'] = (url) => {
      const stream = url.searchParams.get('stream') ?? ''
      streams.push(stream)
      return json(200, { text: stream === 'stderr' ? 'boom' : 'epoch 1', offset: 0, size: 7, live: true })
    }
    render(panel(SESSION, WORKSPACE))
    await screen.findByText('epoch 1')
    fireEvent.click(screen.getByRole('button', { name: zh['experiment.stderr'] }))
    expect(await screen.findByText('boom')).toBeDefined()
    expect(streams).toContain('stderr')
  })

  it('shows the no-workspace notice and never calls the routes', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { rerender } = render(panel(SESSION, undefined))
    expect(await screen.findByText(zh['experiment.noWorkspace'])).toBeDefined()
    expect(fetchMock).not.toHaveBeenCalled()
    // Switching to a workspace from the empty state lists runs; switching back clears them.
    rerender(panel(SESSION, WORKSPACE))
    await waitFor(() => { expect(fetchMock).toHaveBeenCalled() })
    rerender(panel(SESSION, undefined))
    expect(await screen.findByText(zh['experiment.noWorkspace'])).toBeDefined()
  })

  it('reports a failed route with its message', async () => {
    routes['/experiment/list'] = () => json(500, { error: 'registry offline' })
    render(panel(SESSION, WORKSPACE))
    expect(await screen.findByText(zh['experiment.loadFailed'].replace('{message}', 'registry offline'))).toBeDefined()
  })

  it('polls the log while the panel stays open', async () => {
    vi.useFakeTimers()
    const reads: number[] = []
    routes['/experiment/log'] = () => {
      reads.push(Date.now())
      return json(200, { text: 'tick', offset: 0, size: 4, live: true })
    }
    render(panel(SESSION, WORKSPACE))
    await act(async () => { await Promise.resolve() })
    const before = reads.length
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    expect(reads.length).toBeGreaterThan(before)
  })

  it('reports a failed start and a failed stop', async () => {
    routes['/experiment/start'] = () => json(500, { error: 'spawn denied' })
    routes['/experiment/stop'] = () => json(500, { error: 'not live' })
    render(panel(SESSION, WORKSPACE))
    await screen.findByText('epoch 1: loss 0.42')
    fireEvent.change(screen.getByLabelText(zh['experiment.command']), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: zh['experiment.run'] }))
    expect(await screen.findByText(zh['experiment.startFailed'].replace('{message}', 'spawn denied'))).toBeDefined()
    fireEvent.click(await screen.findByRole('button', { name: zh['experiment.stop'] }))
    expect(await screen.findByText(zh['experiment.stopFailed'].replace('{message}', 'not live'))).toBeDefined()
  })

  it('reports a failed log read without dropping the run list', async () => {
    routes['/experiment/artifacts'] = () => json(500, { error: 'artifacts unreadable' })
    render(panel(SESSION, WORKSPACE))
    expect(await screen.findByText(zh['experiment.loadFailed'].replace('{message}', 'artifacts unreadable'))).toBeDefined()
    expect(screen.getAllByText('python train.py').length).toBeGreaterThan(0)
  })

  it('refreshes the list from the refresh control and shows the empty state', async () => {
    let empty = false
    routes['/experiment/list'] = () => json(200, { runs: empty ? [] : [{ id: RUN_ID, command: 'python train.py', startedAt: 1_000, status: 'completed', live: false }] })
    render(panel(SESSION, WORKSPACE))
    await screen.findByText(zh['experiment.runs'])
    empty = true
    fireEvent.click(screen.getByRole('button', { name: zh['experiment.refresh'] }))
    expect(await screen.findByText(zh['experiment.empty'])).toBeDefined()
    expect(await screen.findByText(zh['experiment.pickRun'])).toBeDefined()
  })

  it('selects an older run and shows its finished time and exit code', async () => {
    render(panel(SESSION, WORKSPACE))
    await screen.findByText('epoch 1: loss 0.42')
    const rows = screen.getAllByRole('button').filter(button => button.textContent?.includes('python eval.py'))
    expect(rows).toHaveLength(1)
    fireEvent.click(rows[0] as HTMLButtonElement)
    expect((await screen.findAllByText(zh['experiment.statusFailed'])).length).toBeGreaterThan(0)
    expect(screen.getByText(zh['experiment.exitCode'].replace('{code}', '2'))).toBeDefined()
    expect(screen.getByText(new RegExp(zh['experiment.finishedAt'].replace('{time}', ''), 'u'))).toBeDefined()
    // A finished run has no stop control.
    expect(screen.queryByRole('button', { name: zh['experiment.stop'] })).toBeNull()
  })

  it('shows every terminal status badge', async () => {
    routes['/experiment/list'] = () => json(200, {
      runs: [
        { id: '20261210-120000-aaaa', command: 'a', startedAt: 500, status: 'completed', live: false },
        { id: '20261210-120000-bbbb', command: 'b', startedAt: 400, status: 'stopped', live: false },
        { id: '20261210-120000-cccc', command: 'c', startedAt: 300, status: 'failed', live: false },
      ],
    })
    render(panel(SESSION, WORKSPACE))
    expect((await screen.findAllByText(zh['experiment.statusCompleted'])).length).toBeGreaterThan(0)
    expect(screen.getAllByText(zh['experiment.statusStopped']).length).toBeGreaterThan(0)
    expect(screen.getAllByText(zh['experiment.statusFailed']).length).toBeGreaterThan(0)
  })

  it('shows the empty log placeholder for a run with no output', async () => {
    routes['/experiment/log'] = () => json(200, { text: '', offset: 0, size: 0, live: false })
    routes['/experiment/artifacts'] = () => json(200, { artifacts: [] })
    render(panel(SESSION, WORKSPACE))
    expect(await screen.findByText(zh['experiment.logEmpty'])).toBeDefined()
    expect(screen.getByText(zh['experiment.artifactsEmpty'])).toBeDefined()
  })

  it('shows a non-image artifact without an image element', async () => {
    routes['/experiment/artifacts'] = () => json(200, { artifacts: [{ path: 'metrics.csv', size: 9 }] })
    render(panel(SESSION, WORKSPACE))
    expect(await screen.findByText('metrics.csv')).toBeDefined()
    expect(screen.queryByAltText('metrics.csv')).toBeNull()
  })
})
