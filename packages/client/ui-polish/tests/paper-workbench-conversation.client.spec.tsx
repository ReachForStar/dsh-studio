// @vitest-environment jsdom
/** PaperWorkbenchConversation: the experiment stage renders the shared
 * `conversation.content` Factory with the phase the main Conversation would
 * show, never importing that package's values. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  conversationSnapshot, sessionSnapshot,
} from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import {
  PaperWorkbenchConversation, type PaperWorkbenchConversationProps,
} from '../src/client/PaperWorkbenchConversation.tsx'

const SESSION = 's-1' as SessionId

afterEach(cleanup)

/**
 * Mount the stage with one Session and one Conversation value.
 * `session === null` mounts with no Session; `conversation === null` with no
 * Conversation assembly, exactly like a Session that has not bound a Controller.
 */
function mount(options: {
  readonly session?: SessionSnapshot | null
  readonly conversation?: ReturnType<typeof conversationSnapshot> | null
  readonly summaryBlank?: boolean
} = {}) {
  const session = options.session === undefined ? sessionSnapshot(SESSION) : options.session
  const conversation = options.conversation === undefined ? conversationSnapshot() : options.conversation
  const sessions = options.summaryBlank === undefined
    ? { byId: {} }
    : { byId: { [SESSION]: { blank: options.summaryBlank } } }
  const renderFactorySlot = vi.fn((
    _name: string, _input: { phase: string; hero: boolean },
  ) => <div data-testid="conversation-content" />)
  const openWorkspace = vi.fn(async () => {})
  const props = {
    sessionId: session === null ? undefined : SESSION,
    useSession: (selector: (value: SessionSnapshot | undefined) => unknown) => selector(session ?? undefined),
    useConversation: (selector: (value: ReturnType<typeof conversationSnapshot> | undefined) => unknown) =>
      selector(conversation ?? undefined),
    useSessions: (selector: (state: typeof sessions) => unknown) => selector(sessions),
    renderFactorySlot,
    openWorkspace,
  } as unknown as PaperWorkbenchConversationProps
  render(<PaperWorkbenchConversation {...props} />)
  return { renderFactorySlot, openWorkspace }
}

/** Phase/hero pair the Factory call requests. */
function phaseOf(renderFactorySlot: ReturnType<typeof mount>['renderFactorySlot']) {
  const [, input] = renderFactorySlot.mock.calls[0]!
  return { phase: input.phase, hero: input.hero }
}

describe('PaperWorkbenchConversation', () => {
  it('renders the embedded Factory with the current Session', () => {
    const { renderFactorySlot, openWorkspace } = mount()
    expect(renderFactorySlot).toHaveBeenCalledWith('conversation.content', {
      variant: 'embedded',
      phase: 'active',
      hero: false,
      onWorkspaceSelected: openWorkspace,
    })
  })

  it('shows the hero when no Session is selected', () => {
    const { renderFactorySlot } = mount({ session: null })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'hero', hero: true })
  })

  it('shows the hero when the Conversation assembly is not bound', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true },
      conversation: null,
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'hero', hero: true })
  })

  it('settles while a blank Session replays without a blank summary', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true, openState: 'loading' },
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'settling', hero: false })
  })

  it('shows the hero for a blank Session the summary already proves blank', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true, openState: 'loading' },
      summaryBlank: true,
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'hero', hero: true })
  })

  it('stays active once a prompt was attempted', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true, promptAttempted: true },
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'active', hero: false })
  })

  it('stays active while the Session runs', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true, running: true },
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'active', hero: false })
  })

  it('stays active when a Conversation target is live', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true },
      conversation: conversationSnapshot({ activeTargets: new Set(['chat']) }),
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'active', hero: false })
  })

  it('stays blank while the first turn is still awaited', () => {
    const { renderFactorySlot } = mount({
      session: { ...sessionSnapshot(SESSION), blank: true, awaitingFirstTurn: true, openState: 'open' },
    })
    expect(phaseOf(renderFactorySlot)).toEqual({ phase: 'hero', hero: true })
  })
})
