// Experiment stage body: renders the shared Conversation content in place.
//
// The workbench owns the `paper.workbench.conversation` child slot; the page
// renders it, and this component calls the public `conversation.content`
// Factory by name. No Conversation value is imported: the Factory's occurrence
// inherits the root tree's `session-maybe` binding, so it shows the Session the
// mainView retains without a SessionProvider of its own.

import type { ReactNode } from 'react'
import type { PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ConversationContentInputProps } from '@deepseek-ai/dsh-client-ui-conversation/client'

/** Injected navigation for the embedded Conversation occurrence. */
export interface PaperWorkbenchConversationInjected {
  /** Open the Workspace's blank Session as the main Session. */
  readonly openWorkspace: ConversationContentInputProps['onWorkspaceSelected']
}

/** Props: the child seat's runtime share, the Factory renderer, and the injected workspace pick. */
export type PaperWorkbenchConversationProps =
  PropsRuntime<'paper.workbench.conversation'> & PropsRenderFactories

/**
 * Render the current Session's Conversation body in the experiment stage.
 *
 * The phase mirrors the Conversation shell: a blank Session that is still
 * replaying settles, a blank Session shows the hero, and anything else is
 * active. The predicate is repeated here because the canonical helper is a
 * value export of another client plugin, which the bundle-purity gate forbids
 * importing.
 * @param props - the child seat's Session standard share, the injected pick, and the Factory renderer.
 * @returns the embedded Conversation content.
 */
export function PaperWorkbenchConversation(props: PaperWorkbenchConversationProps): ReactNode {
  const { useSession, useConversation, useSessions, sessionId, renderFactorySlot, openWorkspace } = props
  const session = useSession(value => value)
  const conversation = useConversation(value => value)
  const active = session === undefined || conversation === undefined
    ? false
    : conversation.activeTargets.size > 0
      || (!session.blank && !session.awaitingFirstTurn)
      || session.running
  const summaryBlank = useSessions(state => sessionId === undefined ? undefined : state.byId[sessionId]?.blank)
  const blank = !active && (session === undefined || !session.promptAttempted)
  const settling = session !== undefined
    && blank
    && session.openState === 'loading'
    && summaryBlank !== true
  const hero = session === undefined
    || (blank && (session.openState === 'open' || summaryBlank === true))
  const phase = settling ? 'settling' : hero ? 'hero' : 'active'
  return renderFactorySlot('conversation.content', {
    variant: 'embedded',
    phase,
    hero,
    onWorkspaceSelected: openWorkspace,
  })
}
