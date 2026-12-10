// @vitest-environment jsdom
/** PaperWorkbenchPanel: the three stage tabs, the right-Sidebar reader
 * opener, the embedded experiment panel, and the embedded LaTeX panel. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh } from '../src/client/locales.ts'
import {
  PaperWorkbenchPanel, type PaperWorkbenchPanelProps,
} from '../src/client/PaperWorkbenchPanel.tsx'

const t = makeTranslate(zh)

/** Render the shell with a session-less workspace (both stage bodies tolerate it). */
function shell(openPaperReader: () => boolean) {
  const props = {
    useSession: (selector: (state: { sessionId: string | undefined }) => unknown) => selector({ sessionId: 's-1' }),
    useWorkspaces: (selector: (state: { items: unknown[] }) => unknown) => selector({ items: [] }),
    t,
    openPaperReader,
  } as unknown as PaperWorkbenchPanelProps
  return render(<PaperWorkbenchPanel {...props} />)
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    const url = new URL(input, 'http://localhost')
    if (url.pathname === '/latex/projects') return new Response(JSON.stringify({ projects: [] }), { status: 200 })
    if (url.pathname === '/latex/list') return new Response(JSON.stringify({ files: [] }), { status: 200 })
    return new Response(JSON.stringify({ models: [] }), { status: 200 })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('PaperWorkbenchPanel', () => {
  it('opens on the reading stage and reports that the reader is unavailable', () => {
    shell(() => false)
    expect(screen.getByText(zh['paper.readTitle'])).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(screen.getByText(zh['paper.readerUnavailable'])).toBeDefined()
  })

  it('opens the paper reader through its injected opener', () => {
    const open = vi.fn(() => true)
    shell(open)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.openReader'] }))
    expect(open).toHaveBeenCalledOnce()
    expect(screen.queryByText(zh['paper.readerUnavailable'])).toBeNull()
  })

  it('switches to the experiment stage and renders the run panel', () => {
    shell(() => true)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.experiment'] }))
    expect(screen.getByText(zh['experiment.runs'])).toBeDefined()
    expect(screen.getByText(zh['experiment.noWorkspace'])).toBeDefined()
  })

  it('switches to the writing stage and mounts the LaTeX panel', async () => {
    shell(() => true)
    fireEvent.click(screen.getByRole('button', { name: zh['paper.write'] }))
    // No workspace in this fixture, so the LaTeX panel reports its own empty state.
    expect(await screen.findByText(zh['latex.noWorkspace'])).toBeDefined()
  })
})
