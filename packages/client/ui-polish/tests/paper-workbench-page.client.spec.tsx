// @vitest-environment jsdom
/** PaperWorkbenchPage: the five stages mounted together, the child seats the
 * reader page and the Conversation body fill, their fallbacks, and the embedded
 * writing, version, and drawing panels reading the mainView-retained session. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
// The drawing pane mounts the whiteboard lazily; stub the heavyweight library
// and its unexported stylesheet, as the panel's own suite does.
vi.mock('@excalidraw/excalidraw', () => ({
  Excalidraw: () => null,
  exportToBlob: () => Promise.resolve(new Blob()),
}))
vi.mock('@excalidraw/excalidraw/dist/prod/index.css', () => ({}))
import type { WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh } from '../src/client/locales.ts'
import {
  PaperWorkbenchPage, type PaperWorkbenchPageProps,
} from '../src/client/PaperWorkbenchPage.tsx'
import { PaperWorkbenchIcon } from '../src/client/PaperWorkbenchIcon.tsx'
import { viewedWorkspacePathOf } from '../src/client/panel-workspace.ts'

const t = makeTranslate(zh)
const SESSION = 's-1'
const WORKSPACE = '/ws'

const wid = (id: string): WorkspaceId => id as WorkspaceId

/** One workspace accounting the session, with the required timestamps. */
function workspaceView(): WorkspaceView {
  return {
    workspaceId: wid('w-1'), title: 'workspace', path: WORKSPACE, sessionIds: [SESSION as SessionId],
    createdAt: '2026-12-10T00:00:00.000Z', updatedAt: '2026-12-10T00:00:00.000Z',
  }
}

/**
 * Page props with one mainView-retained session and stubbed child seats.
 * `reader`/`conversation` decide whether each child seat renders its entry or
 * shows the owner fallback, mirroring an unmounted contributing plugin.
 */
function page(options: {
  readonly reader?: boolean
  readonly conversation?: boolean
  readonly openPaperReader?: () => boolean
} = {}) {
  const sessions = {
    byId: { [SESSION]: { retainedBy: { mainView: 1 } } },
  }
  const items = [workspaceView()]
  const showConversation = vi.fn()
  const openPaperReader = vi.fn(options.openPaperReader ?? (() => true))
  const reader = options.reader ?? true
  const conversation = options.conversation ?? true
  const renderSlot: PaperWorkbenchPageProps['renderSlot'] = (key, _owner, opts) => {
    if (key === 'paper.workbench.read') {
      return reader ? <div data-testid="reader-page" /> : opts?.fallback
    }
    if (key === 'paper.workbench.conversation') {
      return conversation ? <div data-testid="conversation-body" /> : opts?.fallback
    }
    throw new Error(`unexpected child slot ${key}`)
  }
  const props = {
    useSessions: (selector: (state: unknown) => unknown) => selector(sessions),
    useWorkspaces: (selector: (state: { items: unknown[] }) => unknown) => selector({ items }),
    useTheme: (selector: (state: { active: { colorScheme: string } }) => unknown) =>
      selector({ active: { colorScheme: 'light' } }),
    t,
    showConversation,
    openPaperReader,
    renderSlot,
  } as unknown as PaperWorkbenchPageProps
  return { props, showConversation, openPaperReader }
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input, 'http://localhost')
    if (url.pathname === '/latex/projects') return new Response(JSON.stringify({ projects: [] }), { status: 200 })
    if (url.pathname === '/git/repos') return new Response(JSON.stringify({ repos: [] }), { status: 200 })
    if (url.pathname === '/git/models') return new Response(JSON.stringify({ models: [] }), { status: 200 })
    return new Response(JSON.stringify({}), { status: 200 })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('panel helpers', () => {
  it('resolves the viewed workspace through the mainView retention', () => {
    const items = [workspaceView()]
    expect(viewedWorkspacePathOf({ byId: { [SESSION]: { retainedBy: { mainView: 1 } } } }, items)).toBe(WORKSPACE)
    expect(viewedWorkspacePathOf({ byId: { [SESSION]: { retainedBy: {} } } }, items)).toBeUndefined()
    expect(viewedWorkspacePathOf({ byId: {} }, items)).toBeUndefined()
  })

  it('renders the sidebar glyph', () => {
    // The glyph reads only its owner share; the standard kit is not part of this rendering contract.
    const props = { size: 16, active: false } as PropsRuntime<'sidebar.panellist'>
    const { container } = render(<PaperWorkbenchIcon {...props} />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})

describe('PaperWorkbenchPage', () => {
  it('opens on the reading stage and keeps every stage mounted', () => {
    const { props } = page()
    render(<PaperWorkbenchPage {...props} />)
    expect(screen.getByRole('tab', { name: zh['paper.read'] }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: zh['paper.experiment'] }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByRole('tab', { name: zh['paper.draw'] })).toBeDefined()
    // Hidden panes stay mounted, so switching tabs never reloads them.
    expect(screen.getByTestId('reader-page')).toBeDefined()
    expect(screen.getByTestId('conversation-body')).toBeDefined()
  })

  it('shows one stage sub-interface at a time', async () => {
    const { props } = page()
    render(<PaperWorkbenchPage {...props} />)
    const readPane = document.getElementById('paper-workbench-read')
    const writePane = document.getElementById('paper-workbench-write')
    expect(readPane?.hasAttribute('hidden')).toBe(false)
    expect(writePane?.hasAttribute('hidden')).toBe(true)

    fireEvent.click(screen.getByRole('tab', { name: zh['paper.write'] }))
    expect(readPane?.hasAttribute('hidden')).toBe(true)
    expect(writePane?.hasAttribute('hidden')).toBe(false)
    // Writing reads the session's workspace from the mainView retention.
    expect(await screen.findByTitle(zh['latex.project'])).toBeDefined()

    fireEvent.click(screen.getByRole('tab', { name: zh['paper.version'] }))
    expect(await screen.findByText(zh['git.noRepo'])).toBeDefined()
    expect(screen.queryByText(zh['git.noWorkspace'])).toBeNull()

    const versionPane = document.getElementById('paper-workbench-version')
    const drawPane = document.getElementById('paper-workbench-draw')
    fireEvent.click(screen.getByRole('tab', { name: zh['paper.draw'] }))
    expect(versionPane?.hasAttribute('hidden')).toBe(true)
    expect(drawPane?.hasAttribute('hidden')).toBe(false)
  })

  it('shows the reader door when no reader page is registered', () => {
    const { props, showConversation, openPaperReader } = page({ reader: false })
    render(<PaperWorkbenchPage {...props} />)
    expect(screen.getByText(zh['paper.readTitle'])).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(showConversation).toHaveBeenCalledOnce()
    expect(openPaperReader).toHaveBeenCalledOnce()
    expect(screen.queryByText(zh['paper.readerUnavailable'])).toBeNull()
  })

  it('reports a missing paper reader after returning to the conversation', () => {
    const { props } = page({ reader: false, openPaperReader: () => false })
    render(<PaperWorkbenchPage {...props} />)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(screen.getByText(zh['paper.readerUnavailable'])).toBeDefined()
  })

  it('shows the conversation fallback when no Conversation surface is mounted', () => {
    const { props } = page({ conversation: false })
    render(<PaperWorkbenchPage {...props} />)
    expect(screen.getByText(zh['paper.conversationUnavailable'])).toBeDefined()
    expect(screen.queryByTestId('conversation-body')).toBeNull()
  })
})
