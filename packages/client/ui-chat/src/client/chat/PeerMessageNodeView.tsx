/** Peer-answer card: another agent's assistant message, attributed to its producer. */

import { memo, useMemo } from 'react'
import type { AssistantBlock, MessageImagesOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ContentBlock } from '@deepseek-ai/dsh-llm/types'
import type { InjectFace, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ChatNodeViewProps, PresentationInjected, ReasoningBodyOwnerProps } from '../contract/slots.ts'
import { AssistantMarkdown } from './AssistantMarkdown.tsx'
import css from './PeerMessageNodeView.module.css'

type PeerRenderSlot = PropsRenderSlots<'conversation.chat.reasoning.body' | 'conversation.chat.message.images'>['renderSlot']
type PeerMessageNodeViewProps = ChatNodeViewProps<'peer-message'> & InjectFace<PresentationInjected>

/**
 * Render an Assistant child slot's content through the root Content Factories.
 * The `reasoning.body` and `message.images` child slots belong to the
 * assistant-step entry and one slot has one declarer, so a peer answer cannot
 * declare them; the Factories carry the same official content to any renderer.
 * @param renderFactorySlot - the framework's Factory renderer for this entry.
 * @returns a renderer accepted by {@link AssistantMarkdown} for both child keys.
 */
function peerChildRenderer(
  renderFactorySlot: PeerMessageNodeViewProps['renderFactorySlot'],
): PeerRenderSlot {
  return (key: string, input: object) => key === 'conversation.chat.reasoning.body'
    ? renderFactorySlot('conversation.chat.reasoning.content', input as ReasoningBodyOwnerProps)
    : renderFactorySlot('conversation.images.content', input as MessageImagesOwnerProps)
}

/**
 * Project durable message content onto the assistant block vocabulary the
 * markdown renderer consumes. Text and reasoning carry their payload; anything
 * else keeps the raw block so an unmodelled part still renders as itself.
 * @param content - durable message content.
 * @returns blocks for the assistant markdown renderer.
 */
function toAssistantBlocks(content: readonly ContentBlock[]): readonly AssistantBlock[] {
  return content.map((block): AssistantBlock => {
    switch (block.type) {
      case 'text':
        return { kind: 'text', text: block.text }
      case 'reasoning':
        return { kind: 'reasoning', text: block.text }
      case 'image':
        return { kind: 'image', attachment: block.attachment }
      default:
        return { kind: 'other', block }
    }
  })
}

/** Keyed Chat renderer for one peer-agent answer. */
export const PeerMessageNodeView = memo(function PeerMessageNodeView({
  node, loadImage, useDisclosure, useGroupAction, usePresentation, renderFactorySlot, t,
}: PeerMessageNodeViewProps) {
  const data = node.data
  const blocks = useMemo(() => toAssistantBlocks(data.content), [data.content])
  const renderSlot = useMemo(() => peerChildRenderer(renderFactorySlot), [renderFactorySlot])
  // The producer line names what the log actually recorded: the peer and the
  // skill. The role id stays on the node for callers that know the role table.
  const producer = data.producer.skill === ''
    ? data.producer.agent
    : `${data.producer.agent} · ${data.producer.skill}`
  return (
    <div className={css.root} data-peer-message={data.messageId} data-peer-role={data.producer.role}>
      <div className={css.header}>
        <span className={css.label}>{t('message.peerAnswer')}</span>
        {producer !== '' && <span className={css.producer} data-peer-producer>{producer}</span>}
      </div>
      <AssistantMarkdown
        blocks={blocks}
        streaming={false}
        loadImage={loadImage}
        useDisclosure={useDisclosure}
        useGroupAction={useGroupAction}
        usePresentation={usePresentation}
        renderSlot={renderSlot}
        t={t}
      />
    </div>
  )
})
