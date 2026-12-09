import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUnpublishedSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { PiEventTranslator } from '@deepseek-ai/dsh-pi-agent-loop'

let ctx: Context

/** A translator wired to a fresh dsh Session with a captured Pi event emitter. */
async function harness() {
  const session = await createUnpublishedSession(ctx, { id: SessionId('pi-s') })
  const translator = new PiEventTranslator(session)
  let listener: (event: unknown) => void = () => {}
  translator.subscribe({
    subscribe(fn: (event: unknown) => void) { listener = fn; return () => {} },
  })
  return { session, translator, emit: (event: unknown) => { listener(event) } }
}

beforeAll(async () => {
  ctx = new Context()
  await ctx.plugin(MemorySessionDataService)
})

afterAll(async () => {
  await ctx.fiber.dispose()
})

describe('PiEventTranslator', () => {
  it('folds a text-only turn into the dsh log', async () => {
    const { session, emit } = await harness()

    emit({ type: 'turn_start' })
    emit({ type: 'message_end', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } })
    emit({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'hello' } })
    emit({
      type: 'message_end',
      message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }], stopReason: 'stop' },
    })
    emit({ type: 'turn_end', message: { stopReason: 'stop' } })

    expect(session.snapshotEvents().map(event => event.type)).toEqual([
      'turn/start',
      'step/start',
      'user/message',
      'assistant/message',
      'step/end',
      'turn/end',
    ])
  })

  it('records tool calls and results inside the step', async () => {
    const { session, emit } = await harness()

    emit({ type: 'turn_start' })
    emit({ type: 'message_end', message: { role: 'user', content: 'list files' } })
    emit({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: [{ type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'ls' } }],
        stopReason: 'toolUse',
      },
    })
    emit({ type: 'tool_execution_end', toolCallId: 'call-1', isError: false, result: { content: [{ type: 'text', text: 'a.txt' }] } })
    emit({ type: 'turn_end', message: { stopReason: 'stop' } })

    expect(session.snapshotEvents().map(event => event.type)).toEqual([
      'turn/start',
      'step/start',
      'user/message',
      'assistant/message',
      'tool/call',
      'tool/result',
      'step/end',
      'turn/end',
    ])
  })

  it('carries the pending dsh request source (rpcId) onto the user message', async () => {
    const { session, translator, emit } = await harness()
    // The browser-prompt source variant (kind 'user' + rpcId) is declared by
    // the api-session-controller layer; assert the type here to model it.
    const source = { kind: 'user' as const, rpcId: 'req-42' }
    translator.setPendingUserSource(source)
    emit({ type: 'turn_start' })
    emit({ type: 'message_end', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } })

    const users = session.snapshotEvents().filter(event => event.type === 'user/message')
    expect(users).toHaveLength(1)
    expect(users[0]?.data.source).toEqual(source)
  })

  it('skips Pi custom injections and keeps only the real user message', async () => {
    const { session, emit } = await harness()

    emit({ type: 'turn_start' })
    emit({ type: 'message_end', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } })
    emit({ type: 'message_end', message: { role: 'custom', customType: 'x', content: 'project conventions…' } })
    emit({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: 'done' }] } })
    emit({ type: 'turn_end', message: { stopReason: 'stop' } })

    const users = session.snapshotEvents().filter(event => event.type === 'user/message')
    expect(users).toHaveLength(1)
    expect(users[0]?.data.content).toEqual([{ type: 'text', text: 'hi' }])
  })

  it('records the pi model route on assistant messages', async () => {
    const session = await createUnpublishedSession(ctx, { id: SessionId('pi-model') })
    const translator = new PiEventTranslator(session, { provider: 'amax', modelId: 'qwen-3.8-27B' })
    let listener: (event: unknown) => void = () => {}
    translator.subscribe({
      subscribe(fn: (event: unknown) => void) { listener = fn; return () => {} },
    })

    listener({ type: 'turn_start' })
    listener({ type: 'message_end', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } })
    listener({
      type: 'message_end',
      message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }], stopReason: 'stop' },
    })

    const assistants = session.snapshotEvents().filter(event => event.type === 'assistant/message')
    expect(assistants).toHaveLength(1)
    expect(assistants[0]?.data.message.source).toEqual({ kind: 'model', provider: 'amax', model: 'qwen-3.8-27B' })
  })
})
