// @vitest-environment jsdom
/** PaperWorkbenchPage: the four-stage global page, its reader/conversation
 * navigation, and the embedded writing and version panels reading the
 * mainView-retained session through the global sessions list. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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

/** Props of the page with one mainView-retained session and its workspace. */
function page(showConversation = vi.fn(), openPaperReader = vi.fn(() => true)) {
  const sessions = {
    byId: { [SESSION]: { retainedBy: { mainView: 1 } } },
  }
  const items = [workspaceView()]
  const props = {
    useSessions: (selector: (state: unknown) => unknown) => selector(sessions),
    useWorkspaces: (selector: (state: { items: unknown[] }) => unknown) => selector({ items }),
    t,
    showConversation,
    openPaperReader,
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
  it('opens on reading and hands the reader request to the conversation', () => {
    const { props, showConversation, openPaperReader } = page()
    render(<PaperWorkbenchPage {...props} />)
    expect(screen.getByText(zh['paper.readTitle'])).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(showConversation).toHaveBeenCalledOnce()
    expect(openPaperReader).toHaveBeenCalledOnce()
  })

  it('reports a missing paper reader after returning to the conversation', () => {
    const { props } = page(vi.fn(), vi.fn(() => false))
    render(<PaperWorkbenchPage {...props} />)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(screen.getByText(zh['paper.readerUnavailable'])).toBeDefined()
  })

  it('returns to the harness conversation from the experiment stage', () => {
    const { props, showConversation } = page()
    render(<PaperWorkbenchPage {...props} />)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.experiment'] }))
    expect(screen.getByText(zh['paper.experimentTitle'])).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openConversation'] }))
    expect(showConversation).toHaveBeenCalledOnce()
  })

  it('mounts the LaTeX panel on the writing stage with the viewed workspace', async () => {
    const { props } = page()
    render(<PaperWorkbenchPage {...props} />)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.write'] }))
    expect(await screen.findByTitle(zh['latex.project'])).toBeDefined()
  })

  it('mounts the Git panel on the version stage with the viewed workspace', async () => {
    const { props } = page()
    render(<PaperWorkbenchPage {...props} />)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.version'] }))
    // The workspace resolved from the mainView retention, so the panel shows
    // its repository-empty state instead of the no-workspace message.
    expect(await screen.findByText(zh['git.noRepo'])).toBeDefined()
    expect(screen.queryByText(zh['git.noWorkspace'])).toBeNull()
  })
})
