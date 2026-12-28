import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import AgentRegistry, { AgentModel, agentEvents } from '@deepseek-ai/dsh-agent'
import type { Agent, AgentStatus } from '@deepseek-ai/dsh-agent'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { ManualCompactionError } from '@deepseek-ai/dsh-compaction'
import { ToolCallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { type Session, SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import type { ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import type { A2ABridgeConfig, A2ADispatchRequest, A2APeerReply } from '@reachforstar/dsh-a2a'
import type { SessionEvent, TurnEndReason } from '@deepseek-ai/dsh-session/types'
import { createInboxStub, createLiveSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as xingchen from '../src/index.ts'
import type { XingchenConfig, XingchenUnitState } from '../src/index.ts'
import * as xingchenClear from '../src/clear.ts'
import { routeXingchen } from '../src/route.ts'

const disposers: (() => Promise<void>)[] = []
const signal = new AbortController().signal

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()?.()
})

interface A2AStub {
  readonly inspect: ReturnType<typeof vi.fn>
  readonly list: ReturnType<typeof vi.fn>
  readonly send: ReturnType<typeof vi.fn>
  readonly skills: ReturnType<typeof vi.fn>
  readonly bridgeConfig?: A2ABridgeConfig
  readonly dispatch: Mock<(request: A2ADispatchRequest) => Promise<unknown>>
}

/** Arguments of one recorded `a2a.send` call. */
interface SentCall {
  readonly peer: string
  readonly text: string
  readonly contextId?: string
}

/** The arguments one `a2a.send` call was recorded with, failing loud when absent. */
function sentCall(stub: A2AStub, index: number): SentCall {
  const call = stub.send.mock.calls[index]?.[0] as SentCall | undefined
  if (call === undefined) throw new Error(`a2a.send call ${String(index)} was not recorded`)
  return call
}

function a2aStub(reply: Partial<A2APeerReply> = {}, peers: readonly string[] = [], bridge?: A2ABridgeConfig): A2AStub {
  return {
    inspect: vi.fn(() => Promise.resolve([])),
    list: vi.fn(() => [...peers]),
    send: vi.fn(() => Promise.resolve({ text: '专家回答', ...reply })),
    skills: vi.fn((agent: string) => (bridge?.skills as Record<string, string[]> | undefined)?.[agent] ?? []),
    ...bridge === undefined ? {} : { bridgeConfig: bridge },
    dispatch: vi.fn((_request: A2ADispatchRequest) => Promise.resolve({ text: '桥回答', agent: 'claude-code', skill: 'code-review', mode: 'direct' })),
  }
}

/** 一份桥配置：三个 agent 的端口与各自的 skill。 */
const BRIDGE = {
  apiKey: '',
  agents: {
    pi: { port: 9310, defaultWorkspace: '' },
    'claude-code': { port: 9320, defaultWorkspace: '' },
    opencode: { port: 9330, defaultWorkspace: '' },
  },
  skills: { pi: ['code-dev', 'analysis'], 'claude-code': ['code-review', 'coding'], opencode: ['analysis'] },
  bus: { bootstrapServers: ['127.0.0.1:9092'], taskTopic: 'a2a.task', eventTopic: 'a2a.event', dlqTopic: 'a2a.dlq', partitions: 6, maxAttempts: 3 },
  piModel: '',
  opencodeModel: '',
  idleMs: 1_800_000,
  taskTimeoutMs: 600_000,
} as unknown as A2ABridgeConfig

/** One live idle agent with a store-created session, as command handlers expect. */
async function stubAgent(ctx: Context, id: string): Promise<{ agent: Agent; session: Session }> {
  const session = await createLiveSession(ctx, { id: SessionId(id) })
  const inbox = createInboxStub()
  let status: AgentStatus = 'idle'
  const agent: Agent = {
    id: session.id,
    options: {},
    session,
    inbox,
    model: new AgentModel(() => ({ lastUsed: null, pending: null }), session, {}),
    ctx: new Context(),
    get status() { return status },
    send: () => {},
    followup: () => {},
    steer: () => {},
    inject(input) { this.inbox.append('next-step', input) },
    cancel() { status = 'idle' },
    runMaintenance: task => task(new AbortController().signal),
    wake() {},
    whenIdle() { return Promise.resolve() },
  }
  return { agent, session }
}

interface SubagentStub {
  readonly startActivation: ReturnType<typeof vi.fn>
}

/** A `ctx.subagents` stub whose spawned seat answers with fixed text. */
function subagentStub(text = '本机专家回答'): SubagentStub {
  return {
    startActivation: vi.fn(() => Promise.resolve({
      result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text }] }),
      dispose: () => Promise.resolve(),
    })),
  }
}

interface Harness {
  readonly ctx: Context
  readonly agent: Agent
  readonly session: Session
  readonly a2a: A2AStub
  readonly subagents: SubagentStub
  readonly plugin: Awaited<ReturnType<Context['plugin']>>
  /** This test's own handle for the plugin's projection; reads share one unit. */
  readonly projection: { stateOf(session: Session): XingchenUnitState }
}

/**
 * Mount the routing stack with stubbed seams.
 * @param stub - A2A seam stub used by `a2a`-mode seats.
 * @param mode - `a2a` pins every seat to its peer; `auto` (the default) lets a
 *   configured peer decide, which stays local on a deployment without peers.
 */
async function harness(stub: A2AStub = a2aStub(), mode: 'auto' | 'a2a' = 'a2a', extra: XingchenConfig = {}): Promise<Harness> {
  const ctx = new Context()
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(CommandRuntime)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(AgentRegistry)
  ctx.provide('a2a', stub as never)
  const subagents = subagentStub()
  ctx.provide('subagents', subagents as never)
  const config: XingchenConfig = mode === 'a2a'
    ? { ...extra, seats: { tianquan: { mode: 'a2a' }, yaoguang: { mode: 'a2a' }, tianliang: { mode: 'a2a' }, ...extra.seats } }
    : extra
  const plugin = await ctx.plugin(xingchen, config)
  disposers.push(async () => { await plugin.dispose() })
  const projection = await ctx.sessionProjections.register(xingchen.xingchenProjectionDefinition)
  const { agent, session } = await stubAgent(ctx, `xingchen-${Math.random()}`)
  ctx.agents.enter(agent)
  await ctx.agents.announce(agent, 'startup')
  return { ctx, agent, session, a2a: stub, subagents, plugin, projection }
}

let toolCounter = 0
/** Run one xingchen_route call through the batch executor and return its settled result. */
async function runTool(ctx: Context, agent: Agent, args: unknown): Promise<ToolExecutionResult> {
  const batch = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: ToolCallId(`xingchen-call-${String(++toolCounter)}`),
      name: 'xingchen_route',
      arguments: JSON.stringify(args),
    }],
    signal,
    agent,
  })
  const settled = batch.results[0]
  if (settled === undefined) throw new Error('xingchen_route produced no result')
  return settled.result
}

/** Model-facing outcome of one tool call, including the failure envelope. */
type ToolOutcome = ToolExecutionResult

function textOf(result: ToolOutcome): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text ?? '').join('')
}

/** Seat answers logged as turn-free assistant messages, in log order. */
function seatReplies(session: { ownEvents(): readonly unknown[] }): { role: string; text: string }[] {
  return session.ownEvents()
    .filter(event => (event as { type: string }).type === 'assistant/peer-message')
    .map((event) => {
      const message = (event as {
        data: { message: { source: { role: string }; content: { type: string; text?: string }[] } }
      }).data.message
      return {
        role: message.source.role,
        text: message.content.filter(block => block.type === 'text').map(block => block.text ?? '').join(''),
      }
    })
}

describe('routeXingchen 启发式路由', () => {
  it('斜杠命令显式指定角色', () => {
    expect(routeXingchen('/review 评估一下架构')).toBe('tianquan')
    expect(routeXingchen('/bug 崩溃了')).toBe('yaoguang')
    expect(routeXingchen('/planning 排个期')).toBe('tianliang')
    expect(routeXingchen('/review')).toBe('tianquan')
  })

  it('命令需要词边界，且只认行首', () => {
    expect(routeXingchen('/reviewer 帮我看看')).toBe('qiming')
    expect(routeXingchen('path/review 在文件里')).toBe('qiming')
    expect(routeXingchen('看看 /bug 用法')).toBe('qiming')
  })

  it('两个以上不同关键词命中才路由，单个信号留给启明', () => {
    expect(routeXingchen('帮我审查一下架构')).toBe('tianquan')
    expect(routeXingchen('审查一下这段代码')).toBe('qiming')
    expect(routeXingchen('这个 bug 崩溃了')).toBe('yaoguang')
    expect(routeXingchen('修一下这个 bug')).toBe('qiming')
    expect(routeXingchen('做个迭代排期')).toBe('tianliang')
    expect(routeXingchen('写个函数')).toBe('qiming')
  })

  it('英文关键词按整词匹配', () => {
    expect(routeXingchen('reproduce the crash and find the root cause')).toBe('yaoguang')
    expect(routeXingchen('debug the module')).toBe('qiming')
    expect(routeXingchen('plan the sprint and breakdown')).toBe('tianliang')
  })

  it('多个角色信号同时命中时取分数最高者', () => {
    expect(routeXingchen('这个 bug 崩溃了，帮我审查一下架构并做排期')).toBe('qiming')
    expect(routeXingchen('复现这个崩溃的根因并给出堆栈')).toBe('yaoguang')
  })
})

describe('@reachforstar/dsh-xingchen 注册', () => {
  it('Loader 可解包模块导出（无 default 导出）', () => {
    expect(xingchen.name).toBe('xingchen')
    expect('default' in xingchen).toBe(false)
    const loader = Object.create(Loader.prototype) as Loader
    expect(loader.unwrapExports(xingchen)).toBe(xingchen)
  })

  it('注册命令、工具与投影；卸载后全部撤出', async () => {
    const test = await harness()
    expect(test.ctx.xingchen).toBeDefined()
    expect(test.ctx.commands.list(test.agent).map(entry => entry.name)).toEqual(
      expect.arrayContaining(['review', 'bug', 'planning']),
    )
    expect(test.ctx.commands.find(test.agent, 'review')?.description).toContain('天权')
    expect(test.ctx.tools.get('xingchen_route')).toBeDefined()
    expect(test.projection.stateOf(test.session)).toEqual({
      lastRole: null,
      dispatchCount: 0,
      lastTurnReason: null,
    })
    await test.plugin.dispose()
    expect(test.ctx.tools.get('xingchen_route')).toBeUndefined()
    expect(test.ctx.commands.find(test.agent, 'review')).toBeUndefined()
  })

  it('系统提示词包含星域路由纪律', async () => {
    const test = await harness()
    const assembly = await test.ctx.systemPrompt.assemble({ agent: test.agent })
    const section = assembly.sections.find(entry => entry.name === 'xingchen:routing')
    expect(section?.text).toContain('星域协作')
    expect(section?.text).toContain('xingchen_route')
  })
})

describe('终止原因与投影视图', () => {
  it('把会话的终态原因裁剪成清单视图', () => {
    expect(xingchen.turnReasonOf({ kind: 'aborted', reason: { kind: 'user' } })).toEqual({ kind: 'aborted', cause: 'user' })
    expect(xingchen.turnReasonOf({ kind: 'blocked' })).toEqual({ kind: 'blocked' })
    expect(xingchen.turnReasonOf({ kind: 'error', error: { message: 'x', code: 'UNKNOWN' } })).toEqual({ kind: 'error' })
    expect(xingchen.turnReasonOf({ kind: 'max-tokens' })).toEqual({ kind: 'max-tokens' })
    expect(xingchen.turnReasonOf({ kind: 'interrupted' })).toEqual({ kind: 'interrupted' })
    // An unmodeled merge-extensible kind surfaces as the generic failure label.
    expect(xingchen.turnReasonOf({ kind: 'future-kind' } as never)).toEqual({ kind: 'error' })
  })

  it('投影线面直接复用单元状态', () => {
    const state = { lastRole: null, dispatchCount: 0, lastTurnReason: null }
    const wire = xingchen.xingchenProjectionDefinition.wire
    if (wire === undefined) throw new Error('the projection declares no wire view')
    expect(wire.view(state)).toBe(state)
  })
})

describe('/review /bug /planning 人面命令', () => {
  it('把任务连同角色章程派发给对应 A2A 对等端', async () => {
    const test = await harness()
    const execution = await test.ctx.commands.execute(
      test.agent, '/review 评估这个 diff', [], signal,
    )
    expect(execution?.result).toEqual({
      kind: 'success',
      text: '天权 已处理：\n\n专家回答',
    })
    expect(test.a2a.send).toHaveBeenCalledTimes(1)
    const call = sentCall(test.a2a, 0)
    expect(call.peer).toBe('claude-code')
    expect(call.text).toContain('你是天权')
    expect(call.text).toContain('评估这个 diff')
  })

  it('把席位答复作为免轮次的 assistant 消息落进会话事件', async () => {
    const test = await harness()
    await test.ctx.commands.execute(test.agent, '/planning 分波交付', [], signal)
    const peer = test.session.ownEvents()
      .filter((event): event is SessionEvent<'assistant/peer-message'> => event.type === 'assistant/peer-message')
    expect(peer).toHaveLength(1)
    const message = peer[0]!.data.message
    expect(message.role).toBe('assistant')
    expect(message.id).not.toBe('')
    // The seat produced the answer, so the source names it and never this Session's model.
    expect(message.source).toMatchObject({ kind: 'a2a-seat', role: 'tianliang' })
    expect(message.source).not.toHaveProperty('provider')
    expect(message.content).toEqual([{ type: 'text', text: '专家回答' }])
  })

  it('bug 与 planning 分别路由到瑶光与天梁', async () => {    const test = await harness()
    await test.ctx.commands.execute(test.agent, '/bug 复现崩溃', [], signal)
    await test.ctx.commands.execute(test.agent, '/planning 分波交付', [], signal)
    expect(sentCall(test.a2a, 0).peer).toBe('pi')
    expect(sentCall(test.a2a, 1).peer).toBe('opencode')
  })

  it('空任务回用法错误，不发起调用', async () => {
    const test = await harness()
    const execution = await test.ctx.commands.execute(test.agent, '/review', [], signal)
    expect(execution?.result).toEqual({
      kind: 'error',
      text: '用法：/review <任务描述>（架构评估与代码审查）',
    })
    expect(test.a2a.send).not.toHaveBeenCalled()
  })

  it('对等端不可达时以错误结果落定', async () => {
    const stub = a2aStub()
    stub.send.mockRejectedValue(new Error('no A2A peer named "pi"; configured peers are (none)'))
    const test = await harness(stub)
    const execution = await test.ctx.commands.execute(test.agent, '/bug 复现崩溃', [], signal)
    expect(execution?.result.kind).toBe('error')
    expect((execution?.result as { text: string }).text).toContain('no A2A peer named "pi"')
  })

  it('同一会话对同一角色的多轮派发续接对端会话', async () => {
    const test = await harness(a2aStub({ contextId: 'peer-ctx-1' }))
    await test.ctx.commands.execute(test.agent, '/bug 第一轮', [], signal)
    await test.ctx.commands.execute(test.agent, '/bug 第二轮', [], signal)
    const second = sentCall(test.a2a, 1)
    expect(second.contextId).toBe('peer-ctx-1')
  })

  it('不同角色各自保持独立的对端会话', async () => {
    const test = await harness(a2aStub({ contextId: 'peer-ctx' }))
    await test.ctx.commands.execute(test.agent, '/bug 瑶光一轮', [], signal)
    await test.ctx.commands.execute(test.agent, '/review 天权一轮', [], signal)
    const second = sentCall(test.a2a, 1)
    expect(second.contextId).toBeUndefined()
  })
})

describe('本机专家席（默认）', () => {
  it('命令派发走 ctx.subagents，并带上角色章程', async () => {
    const test = await harness(a2aStub(), 'auto')
    const execution = await test.ctx.commands.execute(test.agent, '/review 评估这个 diff', [], signal)
    expect(execution?.result).toEqual({ kind: 'success', text: '天权 已处理：\n\n本机专家回答' })
    expect(test.a2a.send).not.toHaveBeenCalled()
    expect(test.subagents.startActivation).toHaveBeenCalledTimes(1)
    const [spec] = test.subagents.startActivation.mock.calls[0] as [{
      provider: string
      prompt: { type: string; text: string }[]
      parent: Agent
    }]
    expect(spec.provider).toBe('spawn')
    expect(spec.parent).toBe(test.agent)
    expect(spec.prompt[0]?.text).toContain('你是天权')
    expect(spec.prompt[0]?.text).toContain('评估这个 diff')
  })

  it('工具委派返回本机席位的回答', async () => {
    const test = await harness(a2aStub(), 'auto')
    const result = await runTool(test.ctx, test.agent, { role: 'yaoguang', task: '复现崩溃' })
    expect(result.isError).toBe(false)
    expect(textOf(result)).toBe('[瑶光] 本机专家回答')
    expect(test.a2a.send).not.toHaveBeenCalled()
    expect(test.subagents.startActivation).toHaveBeenCalledTimes(1)
  })

  it('本机席位超时后释放子运行并以错误结果落定，不再无限等待', async () => {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    ctx.provide('a2a', a2aStub() as never)
    const stuck = {
      result: new Promise(() => {}),
      dispose: vi.fn(() => Promise.resolve()),
    }
    const slow = { startActivation: vi.fn(() => Promise.resolve(stuck)) }
    ctx.provide('subagents', slow as never)
    const plugin = await ctx.plugin(xingchen, { seats: { tianquan: { timeoutMs: 5 } } })
    disposers.push(async () => { await plugin.dispose() })
    const { agent } = await stubAgent(ctx, `xingchen-timeout-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    const execution = await ctx.commands.execute(agent, '/review 评估', [], signal)
    expect(execution?.result.kind).toBe('error')
    expect((execution?.result as { text: string }).text).toContain('未完成')
    expect(stuck.dispose).toHaveBeenCalledTimes(1)
  })

  it('超时释放子运行时忽略释放本身的失败', async () => {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    ctx.provide('a2a', a2aStub() as never)
    const stuck = {
      result: new Promise(() => {}),
      dispose: vi.fn(() => Promise.reject(new Error('dispose failed'))),
    }
    ctx.provide('subagents', { startActivation: vi.fn(() => Promise.resolve(stuck)) } as never)
    const plugin = await ctx.plugin(xingchen, { seats: { tianquan: { timeoutMs: 5 } } })
    disposers.push(async () => { await plugin.dispose() })
    const { agent } = await stubAgent(ctx, `xingchen-timeout-dispose-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    const execution = await ctx.commands.execute(agent, '/review 评估', [], signal)
    expect((execution?.result as { text: string }).text).toContain('已释放子运行')
    expect(stuck.dispose).toHaveBeenCalledTimes(1)
  })

  it('席位激活抛错时落定为失败文本并释放子运行', async () => {
    const test = await harness(a2aStub(), 'auto')
    const dispose = vi.fn(() => Promise.resolve())
    test.subagents.startActivation.mockResolvedValueOnce({
      result: Promise.reject(new Error('spawn failed')),
      dispose,
    })
    const execution = await test.ctx.commands.execute(test.agent, '/review 评估', [], signal)
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(execution?.result)).toContain('spawn failed')
  })

  it('按子代理的结束原因落定 killed 与 failed 的细节', async () => {
    const cases: readonly [Record<string, unknown>, string][] = [
      [{ stopReason: 'aborted' }, '（killed）'],
      [{ stopReason: 'aborted', diagnostic: 'provider gone' }, 'aborted; diagnostic: provider gone'],
      [{ stopReason: 'failed' }, '（failed）'],
      [{ stopReason: 'failed', diagnostic: 'boom' }, 'failed; diagnostic: boom'],
    ]
    for (const [result, expected] of cases) {
      const test = await harness(a2aStub(), 'auto')
      test.subagents.startActivation.mockResolvedValueOnce({
        result: Promise.resolve({ ...result, output: [] }),
        dispose: () => Promise.resolve(),
      })
      const execution = await test.ctx.commands.execute(test.agent, '/review 评估', [], signal)
      expect(JSON.stringify(execution?.result), expected).toContain(expected)
    }
  })

  it('空答复不落进会话', async () => {
    const test = await harness(a2aStub(), 'auto')
    test.subagents.startActivation.mockResolvedValueOnce({
      result: Promise.resolve({ stopReason: 'completed', output: [] }),
      dispose: () => Promise.resolve(),
    })
    await test.ctx.commands.execute(test.agent, '/review 评估', [], signal)
    expect(test.session.snapshotEvents().some(event => event.type === 'assistant/peer-message')).toBe(false)
  })

  it('席位启动失败时记下失败进度并让路由继续', async () => {
    const test = await harness(a2aStub(), 'auto')
    test.subagents.startActivation.mockRejectedValueOnce(new Error('no provider'))
    const execution = await test.ctx.commands.execute(test.agent, '/review 评估', [], signal)
    // The command face reports the seat failure instead of publishing a reply.
    expect(execution?.result).toEqual({ kind: 'error', text: '天权 委派失败：no provider' })
  })

  it('席位启动抛出的非 Error 值同样记进命令错误', async () => {
    const test = await harness(a2aStub(), 'auto')
    test.subagents.startActivation.mockRejectedValueOnce('spawn unavailable')
    const execution = await test.ctx.commands.execute(test.agent, '/review 评估', [], signal)
    expect(execution?.result).toEqual({ kind: 'error', text: '天权 委派失败：spawn unavailable' })
  })

  it('子运行释放失败不掩盖席位结果', async () => {
    const completed = await harness(a2aStub(), 'auto')
    completed.subagents.startActivation.mockResolvedValueOnce({
      result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: '答' }] }),
      dispose: () => Promise.reject(new Error('dispose failed')),
    })
    const done = await completed.ctx.commands.execute(completed.agent, '/review 评估', [], signal)
    expect(JSON.stringify(done?.result)).toContain('答')

    const failed = await harness(a2aStub(), 'auto')
    failed.subagents.startActivation.mockResolvedValueOnce({
      result: Promise.reject(new Error('spawn failed')),
      dispose: () => Promise.reject(new Error('dispose failed')),
    })
    const gone = await failed.ctx.commands.execute(failed.agent, '/review 评估', [], signal)
    expect(JSON.stringify(gone?.result)).toContain('spawn failed')
  })

  it('不带取消信号派发时仍正常完成', async () => {
    const peer = await harness(a2aStub({}, ['claude-code']), 'a2a')
    expect(await peer.ctx.xingchen.dispatch('tianquan', '称量架构', peer.agent))
      .toEqual({ text: '专家回答' })
    const bridged = await harness(a2aStub({}, ['claude-code'], BRIDGE), 'a2a')
    expect(await bridged.ctx.xingchen.dispatch('tianquan', '称量架构', bridged.agent))
      .toEqual({ text: '桥回答' })
    expect(bridged.a2a.dispatch.mock.calls[0]?.[0]).not.toHaveProperty('signal')
    const local = await harness(a2aStub(), 'auto')
    expect(await local.ctx.xingchen.dispatch('tianquan', '称量架构', local.agent))
      .toEqual({ text: '本机专家回答', state: 'completed' })
  })

  it('对等端已配置时席位默认走 a2a，未配置时留在本机', async () => {
    const bridged = await harness(a2aStub({}, ['claude-code', 'pi', 'opencode']), 'auto')
    await bridged.ctx.commands.execute(bridged.agent, '/review 评估', [], signal)
    expect(bridged.a2a.send).toHaveBeenCalledTimes(1)
    expect(bridged.subagents.startActivation).not.toHaveBeenCalled()
    const plain = await harness(a2aStub(), 'auto')
    await plain.ctx.commands.execute(plain.agent, '/review 评估', [], signal)
    expect(plain.a2a.send).not.toHaveBeenCalled()
    expect(plain.subagents.startActivation).toHaveBeenCalledTimes(1)
  })

  it('seats.<role>.model 解析成子代理模型路由；格式不对则拒绝装配', async () => {
    /** A bare context with the stubs the routing service injects. */
    const bare = async (): Promise<{ ctx: Context; subagents: SubagentStub }> => {
      const ctx = new Context()
      await ctx.plugin(MemorySessionDataService)
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(CommandRuntime)
      await ctx.plugin(SystemPrompt)
      await ctx.plugin(ToolRuntime)
      await ctx.plugin(NativeToolExecutor)
      await ctx.plugin(AgentRegistry)
      ctx.provide('a2a', a2aStub() as never)
      const subagents = subagentStub()
      ctx.provide('subagents', subagents as never)
      return { ctx, subagents }
    }
    const { ctx, subagents } = await bare()
    const plugin = await ctx.plugin(xingchen, { seats: { tianliang: { model: 'amax/qwen-3.8-27B' } } })
    disposers.push(async () => { await plugin.dispose() })
    const { agent } = await stubAgent(ctx, `xingchen-seat-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    await ctx.commands.execute(agent, '/planning 排期', [], signal)
    const spec = subagents.startActivation.mock.calls[0]?.[0] as {
      agentOptions?: { provider: string; model: string }
    }
    expect(spec.agentOptions).toEqual({ provider: 'amax', model: 'qwen-3.8-27B' })
    // A malformed model route fails activation instead of silently running the
    // parent's route. A fresh context is required: Cordis reuses the activation
    // of a plugin already mounted on this one.
    const invalid = await bare()
    await invalid.ctx.plugin(xingchen, { seats: { tianquan: { model: 'no-slash' } } })
    expect(invalid.ctx.get('xingchen') === undefined).toBe(true)
  })
})

describe('xingchen_route 委派工具', () => {
  it('把自包含任务委派给专家角色并带角色前缀返回', async () => {
    const test = await harness()
    const result = await runTool(test.ctx, test.agent, { role: 'tianquan', task: '称量这段架构' })
    expect(test.a2a.send).toHaveBeenCalledTimes(1)
    expect(textOf(result)).toBe('[天权] 专家回答')
  })

  it('角色与任务在工具层校验，失败以错误结果落定', async () => {
    const test = await harness()
    const wrongRole = await runTool(test.ctx, test.agent, { role: 'qiming', task: '写个函数' })
    expect(wrongRole.isError).toBe(true)
    expect(textOf(wrongRole)).toContain('"role" must be one of')
    const emptyTask = await runTool(test.ctx, test.agent, { role: 'yaoguang', task: '  ' })
    expect(emptyTask.isError).toBe(true)
    expect(textOf(emptyTask)).toContain('requires a non-empty self-contained task')
    expect(test.a2a.send).not.toHaveBeenCalled()
  })

  it('presentCall 出角色卡片，参数不符时回退通用卡片', async () => {
    const test = await harness()
    const definition = test.ctx.tools.get('xingchen_route')
    expect(definition?.presentCall?.({ role: 'yaoguang', task: '复现崩溃' })).toEqual({
      card: 'generic',
      title: '星域 · 瑶光',
      kind: 'other',
      rawInput: '复现崩溃',
    })
    expect(definition?.presentCall?.({ role: 'tianquan', task: '称量架构' })?.title).toBe('星域 · 天权')
    // Replay of logged arguments from an older schema must not throw or render a
    // half-built card.
    expect(definition?.presentCall?.({ role: 'weird', task: 'x' })).toBeUndefined()
  })
})

describe('直接构造与工具展示面', () => {
  it('不经插件校验、直接构造时按空配置补齐席位与章程', async () => {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    ctx.provide('a2a', a2aStub() as never)
    const subagents = subagentStub()
    ctx.provide('subagents', subagents as never)
    const service = new xingchen.XingchenService(ctx, {})
    const { agent } = await stubAgent(ctx, `xingchen-direct-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    // 空配置下席位留在本机、章程取默认、技能取默认。
    const reply = await service.dispatch('tianquan', '称量架构', agent)
    expect(reply).toEqual({ text: '本机专家回答', state: 'completed' })
    const [spec] = subagents.startActivation.mock.calls[0] as [{ provider: string; label: string; prompt: { text: string }[] }]
    expect(spec.provider).toBe('spawn')
    expect(spec.label).toBe('天权')
    expect(spec.prompt[0]?.text).toContain('你是天权')
  })

  it('渲染未知角色时不加角色前缀，缺调用会话时工具直接失败', async () => {
    const test = await harness()
    const definition = test.ctx.tools.get('xingchen_route')
    expect(definition?.output.render?.({ role: 'weird', text: '裸答案' }, { role: 'weird', text: '裸答案' }))
      .toEqual([{ type: 'text', text: '裸答案' }])
    expect(definition?.output.render?.({ role: 'tianquan', text: '答' }, { role: 'tianquan', text: '答' }))
      .toEqual([{ type: 'text', text: '[天权] 答' }])
    await expect(definition?.execute?.({ role: 'tianquan', task: '称量' }, {
      signal,
    } as never)).rejects.toThrow('requires a calling agent')
  })
})

describe('xingchen 会话投影', () => {
  it('折叠命令派发、工具委派与轮次终止', async () => {
    const test = await harness()
    const { session } = test
    session.append('turn/start', { turn: 1 })
    session.append('command/run', {
      commandId: 'cmd-1' as never,
      name: 'review',
      args: '评估',
      source: { kind: 'user' },
    })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('call-fold-1'),
      name: 'xingchen_route',
      arguments: JSON.stringify({ role: 'yaoguang', task: '复现' }),
    })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    expect(test.projection.stateOf(session)).toEqual({
      lastRole: 'yaoguang',
      dispatchCount: 2,
      lastTurnReason: { kind: 'completed' },
    })
  })

  it('忽略非星域命令与参数异常的委派调用', async () => {
    const test = await harness()
    const { session } = test
    session.append('command/run', {
      commandId: 'cmd-2' as never,
      name: 'compact',
      source: { kind: 'user' },
    })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('call-fold-2'),
      name: 'xingchen_route',
      arguments: '{broken',
    })
    expect(test.projection.stateOf(session)).toEqual({
      lastRole: null,
      dispatchCount: 0,
      lastTurnReason: null,
    })
  })

  it('工具委派认第三天梁席位，非专家角色名不改投影', async () => {
    const test = await harness()
    const { session } = test
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('call-fold-3'),
      name: 'xingchen_route',
      arguments: JSON.stringify({ role: 'tianliang', task: '排期' }),
    })
    expect(test.projection.stateOf(session)).toMatchObject({ lastRole: 'tianliang', dispatchCount: 1 })
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('call-fold-4'),
      name: 'xingchen_route',
      arguments: JSON.stringify({ role: 'qiming', task: '写个函数' }),
    })
    expect(test.projection.stateOf(session)).toMatchObject({ lastRole: 'tianliang', dispatchCount: 1 })
  })

  it('手动停止的轮次终止回投影为 user 原因的 aborted', async () => {
    const test = await harness()
    test.session.append('turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } })
    const state = test.projection.stateOf(test.session)
    expect(state.lastTurnReason).toEqual({ kind: 'aborted', cause: 'user' })
  })
})

describe('turnReasonOf 终止原因裁剪', () => {
  it('未建模的合并扩展类型映射为通用错误标签', () => {
    expect(xingchen.turnReasonOf({ kind: 'custom-reason' } as unknown as TurnEndReason))
      .toEqual({ kind: 'error' })
  })
})

describe('@reachforstar/dsh-xingchen/clear', () => {
  interface ClearHarness {
    readonly ctx: Context
    readonly agent: Agent
    readonly compactNow: ReturnType<typeof vi.fn>
  }

  async function clearHarness(compactNow: ReturnType<typeof vi.fn>): Promise<ClearHarness> {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(AgentRegistry)
    ctx.provide('compaction', { compactNow } as never)
    const plugin = await ctx.plugin(xingchenClear)
    disposers.push(async () => { await plugin.dispose() })
    const { agent } = await stubAgent(ctx, `xingchen-clear-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    return { ctx, agent, compactNow }
  }

  it('注册 /clear 并在无参数时执行全量压缩', async () => {
    const test = await clearHarness(vi.fn(() => Promise.resolve({
      shadowedSeqs: [1, 2],
      shadowedTokenCount: 120,
      summarySeq: 3,
    })))
    expect(xingchenClear.name).toBe('xingchen-clear')
    expect('default' in xingchenClear).toBe(false)
    const execution = await test.ctx.commands.execute(test.agent, '/clear', [], signal)
    expect(execution?.result).toEqual({
      kind: 'success',
      text: '上下文已清理：2 条历史被压缩为摘要（约 120 tokens）。',
      sourceEventSeq: 3,
    })
    expect(test.compactNow).toHaveBeenCalledTimes(1)
  })

  it('无可压缩历史时给出说明；带参数时回用法', async () => {
    const test = await clearHarness(vi.fn(() => Promise.resolve(null)))
    expect((await test.ctx.commands.execute(test.agent, '/clear', [], signal))?.result).toEqual({
      kind: 'success',
      text: '暂无可清理的上下文。',
    })
    expect((await test.ctx.commands.execute(test.agent, '/clear 全部', [], signal))?.result).toEqual({
      kind: 'error',
      text: 'Usage: /clear (no arguments)',
    })
    expect(test.compactNow).toHaveBeenCalledTimes(1)
  })

  it('取消与未知错误分别落定与上抛', async () => {
    const controller = new AbortController()
    const cancelled = await clearHarness(vi.fn(() => {
      controller.abort()
      return Promise.reject(new Error('transport lost'))
    }))
    // The handler reports the cancellation; the runtime then rejects with its own abort.
    await expect(cancelled.ctx.commands.execute(cancelled.agent, '/clear', [], controller.signal))
      .rejects.toThrow(/abort/i)

    // Outside the compaction taxonomy the failure is not swallowed.
    const unknown = await clearHarness(vi.fn(() => Promise.reject(new Error('transport lost'))))
    await expect(unknown.ctx.commands.execute(unknown.agent, '/clear', [], signal))
      .rejects.toThrow('transport lost')
  })

  it('压缩域错误落定为错误结果', async () => {
    const test = await clearHarness(vi.fn(() => Promise.reject(new ManualCompactionError('busy', 'busy'))))
    const execution = await test.ctx.commands.execute(test.agent, '/clear', [], signal)
    expect(execution?.result).toEqual({
      kind: 'error',
      text: '上下文清理失败（busy）；该轮尝试已记录在会话日志中。',
    })
  })
})

describe('进度上报 xingchen/dispatch-progress', () => {
  function progressEvents(session: { ownEvents(): readonly unknown[] }): {
    role: string
    callId?: unknown
    commandId?: unknown
    agent: string
    skill: string
    mode: string
    state?: string
    text: string
  }[] {
    return session.ownEvents()
      .filter(event => (event as { type: string }).type === 'xingchen/dispatch-progress')
      .map(event => (event as { data: never }).data)
  }

  it('命令路径把对端进度写入会话事件，终态强制补报一次并带 commandId', async () => {
    const stub = a2aStub({}, ['claude-code'], BRIDGE)
    stub.dispatch.mockImplementation((request: A2ADispatchRequest) => {
      request.onProgress?.({ state: 'TASK_STATE_WORKING', text: '第一段' })
      request.onProgress?.({ state: 'TASK_STATE_WORKING', text: '第一段' + 'a'.repeat(250) })
      return Promise.resolve({
        text: '第一段' + 'a'.repeat(250),
        state: 'TASK_STATE_COMPLETED',
        contextId: 'c1',
        agent: 'claude-code',
        skill: 'code-review',
        mode: 'direct',
      })
    })
    const test = await harness(stub)
    await test.ctx.commands.execute(test.agent, '/review 评估一下', [], signal)
    const events = progressEvents(test.session)
    expect(events).toEqual([
      expect.objectContaining({ role: 'tianquan', agent: 'claude-code', skill: 'code-review', mode: 'direct', state: 'TASK_STATE_WORKING', text: '第一段' }),
      expect.objectContaining({ state: 'TASK_STATE_WORKING', text: '第一段' + 'a'.repeat(250) }),
      expect.objectContaining({ state: 'TASK_STATE_COMPLETED', text: '第一段' + 'a'.repeat(250) }),
    ])
    expect(events.every(event => typeof event.commandId === 'string' && event.commandId.length > 0)).toBe(true)
    expect(events.every(event => event.callId === undefined)).toBe(true)
  })

  it('工具路径的进度事件带本次调用的 callId', async () => {
    const stub = a2aStub({}, ['claude-code'], BRIDGE)
    stub.dispatch.mockImplementation((request: A2ADispatchRequest) => {
      request.onProgress?.({ state: 'TASK_STATE_WORKING', text: '进行中' })
      return Promise.resolve({ text: '结论', state: 'TASK_STATE_COMPLETED', contextId: 'c2', agent: 'claude-code', skill: 'code-review', mode: 'direct' })
    })
    const test = await harness(stub)
    const before = toolCounter
    await runTool(test.ctx, test.agent, { role: 'tianquan', task: '称量这段架构' })
    const events = progressEvents(test.session)
    expect(events).toHaveLength(2)
    expect(events.every(event => event.callId === `xingchen-call-${String(before + 1)}`)).toBe(true)
    expect(events.every(event => event.commandId === undefined)).toBe(true)
  })

  it('节流：状态与文本都小步前进时只在首尾各报一次', async () => {
    const stub = a2aStub({}, ['claude-code'], BRIDGE)
    stub.dispatch.mockImplementation((request: A2ADispatchRequest) => {
      for (let i = 1; i <= 50; i += 1) request.onProgress?.({ state: 'TASK_STATE_WORKING', text: 'a'.repeat(i) })
      return Promise.resolve({ text: 'a'.repeat(50), state: 'TASK_STATE_COMPLETED', contextId: 'c3', agent: 'claude-code', skill: 'code-review', mode: 'direct' })
    })
    const test = await harness(stub)
    await test.ctx.commands.execute(test.agent, '/review 评估一下', [], signal)
    const events = progressEvents(test.session)
    expect(events.map(event => ({ state: event.state, text: event.text }))).toEqual([
      { state: 'TASK_STATE_WORKING', text: 'a' },
      { state: 'TASK_STATE_COMPLETED', text: 'a'.repeat(50) },
    ])
  })

  it('本机席位不产生进度事件；失败态的命令落定为错误结果', async () => {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    ctx.provide('a2a', a2aStub() as never)
    const failed = { startActivation: vi.fn(() => Promise.resolve({
      result: Promise.resolve({ stopReason: 'error', output: [] }),
      dispose: vi.fn(() => Promise.resolve()),
    })) }
    ctx.provide('subagents', failed as never)
    const plugin = await ctx.plugin(xingchen, {})
    disposers.push(async () => { await plugin.dispose() })
    const { agent } = await stubAgent(ctx, `xingchen-fail-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    const execution = await ctx.commands.execute(agent, '/review 评估一下', [], signal)
    expect(progressEvents(agent.session)).toEqual([])
    const result = execution?.result as { kind: string; text: string }
    expect(result.kind).toBe('error')
    expect(result.text).toContain('failed')
    expect(failed.startActivation).toHaveBeenCalledTimes(1)
  })
})

describe('席位走 a2a-bridge 方案', () => {
  it('桥 agent 走 dispatch，带上角色 skill 与通道，并续接对端会话', async () => {
    const stub = a2aStub({}, ['claude-code'], BRIDGE)
    stub.dispatch.mockResolvedValue({ text: '天权结论', contextId: 'bridge-ctx', state: 'TASK_STATE_COMPLETED', agent: 'claude-code', skill: 'coding', mode: 'bus' })
    const test = await harness(stub, 'a2a', {
      peers: { tianquan: 'claude-code' },
      seats: { tianquan: { mode: 'a2a', skill: 'coding', channel: 'bus' } },
    })
    await test.ctx.commands.execute(test.agent, '/review 审查一下', [], signal)
    expect(stub.dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      agent: 'claude-code',
      skill: 'coding',
      mode: 'bus',
      wait: true,
    }))
    expect(stub.send).not.toHaveBeenCalled()
    await test.ctx.commands.execute(test.agent, '/review 再审一次', [], signal)
    expect(stub.dispatch.mock.calls[1]?.[0]).toMatchObject({ contextId: 'bridge-ctx' })
  })

  it('未配置 skill 时按角色取默认值：天权审查、瑶光与天梁调研分析', async () => {
    const stub = a2aStub({}, ['pi', 'claude-code', 'opencode'], BRIDGE)
    const test = await harness(stub, 'a2a', {
      peers: { tianquan: 'claude-code', yaoguang: 'pi', tianliang: 'opencode' },
    })
    for (const name of ['review', 'bug', 'planning']) {
      await test.ctx.commands.execute(test.agent, `/${name} 做点事`, [], signal)
    }
    expect(stub.dispatch.mock.calls.map(call => (call[0] as { skill: string }).skill))
      .toEqual(['code-review', 'analysis', 'analysis'])
    expect(stub.dispatch.mock.calls.map(call => (call[0] as { mode: string }).mode))
      .toEqual(['direct', 'direct', 'direct'])
  })

  it('对等端不在桥里时退回通用发送，并把 skill 放进元数据', async () => {
    const stub = a2aStub({ text: '通用回答' }, ['custom'], BRIDGE)
    const test = await harness(stub, 'a2a', { peers: { tianquan: 'custom' } })
    await test.ctx.commands.execute(test.agent, '/review 看看', [], signal)
    expect(stub.dispatch).not.toHaveBeenCalled()
    expect(sentCall(stub, 0)).toMatchObject({ peer: 'custom' })
    expect(stub.send.mock.calls[0]?.[0]).toMatchObject({ metadata: { skill: 'code-review' } })
  })

  it('席位以失败态结束时命令落定为错误结果', async () => {
    const stub = a2aStub({ text: 'fetch failed', state: 'TASK_STATE_FAILED' })
    const test = await harness(stub)
    const execution = await test.ctx.commands.execute(test.agent, '/bug 重现一下', [], signal)
    const result = execution?.result as { kind: string; text: string }
    expect(result.kind).toBe('error')
    expect(result.text).toContain('TASK_STATE_FAILED')
    expect(result.text).toContain('fetch failed')
  })
})

describe('自动路由：专家消息不经路由代理的工具调用', () => {
  /** One user message as the loop hands it to `agent/pre-step`. */
  function userStep(text: string): { messages: UserMessage[]; turn: number; step: number } {
    return { messages: [createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })], turn: 1, step: 1 }
  }

  /** Run the step waterfall as the loop would, returning the admitted messages. */
  async function runStep(
    ctx: Context,
    agent: Agent,
    payload: { messages: UserMessage[]; turn: number; step: number },
  ): Promise<UserMessage[]> {
    const decision = await agentEvents(ctx, agent).waterfall('agent/pre-step', {
      ...payload, signal, modelSelection: { provider: 'stub', model: 'stub' },
    }, () => Promise.resolve({ kind: 'enter', messages: payload.messages }))
    return decision.kind === 'reject' ? [] : decision.messages
  }

  it('专家消息由对应席位回答，并作为免轮次助手消息落进会话', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    const admitted = await runStep(test.ctx, test.agent, userStep('这个 bug 崩溃了，帮我复现根因'))
    expect(test.subagents.startActivation).toHaveBeenCalledTimes(1)
    const [spec] = test.subagents.startActivation.mock.calls[0] as [{ prompt: { text: string }[] }]
    expect(spec.prompt[0]?.text).toContain('你是瑶光')
    expect(seatReplies(test.session)).toEqual([expect.objectContaining({ role: 'yaoguang', text: '本机专家回答' })])
    // The message still reaches the model: withholding it would end the turn
    // with no model call at all.
    expect(admitted).toHaveLength(1)
  })

  it('没有专家信号的消息留给启明', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    await runStep(test.ctx, test.agent, userStep('写个函数'))
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
    expect(seatReplies(test.session)).toEqual([])
  })

  it('未配置 autoRoute 时不路由，行为与既有配置一致', async () => {
    const test = await harness(a2aStub(), 'auto')
    expect(test.ctx.get('xingchen')).toBeDefined()
    const decision = await agentEvents(test.ctx, test.agent).waterfall('agent/pre-step', {
      ...userStep('这个 bug 崩溃了，帮我复现根因'), signal, modelSelection: { provider: 'stub', model: 'stub' },
    }, () => Promise.resolve({ kind: 'enter', messages: [] }))
    expect(decision).toEqual({ kind: 'enter', messages: [] })
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
  })

  it('autoRoute.enabled 为 false 时不路由', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: false } })
    await runStep(test.ctx, test.agent, userStep('这个 bug 崩溃了，帮我复现根因'))
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
  })

  it('holdRole 默认保持已定角色：后续没有关键词的消息不换角色', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    test.session.append('command/run', {
      commandId: 'cmd-hold' as never, name: 'bug', args: '复现', source: { kind: 'user' },
    })
    await runStep(test.ctx, test.agent, userStep('继续看这个'))
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
  })

  it('holdRole 为 false 时后续消息重新按启发式判定', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true, holdRole: false } })
    test.session.append('command/run', {
      commandId: 'cmd-free' as never, name: 'bug', args: '复现', source: { kind: 'user' },
    })
    await runStep(test.ctx, test.agent, userStep('帮我审查一下架构'))
    expect(seatReplies(test.session)).toEqual([expect.objectContaining({ role: 'tianquan' })])
  })

  it('holdRole 保持已定角色：后续消息路由到别的角色也不换席位', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    test.session.append('command/run', {
      commandId: 'cmd-hold-mismatch' as never, name: 'bug', args: '复现', source: { kind: 'user' },
    })
    await runStep(test.ctx, test.agent, userStep('帮我审查一下架构'))
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
    expect(seatReplies(test.session)).toEqual([])
  })

  it('席位派发抛错时把失败连同原因记下，并让路由继续', async () => {
    const thrown = a2aStub({}, ['claude-code'])
    thrown.send.mockRejectedValueOnce(new Error('peer unreachable'))
    const test = await harness(thrown, 'a2a', { autoRoute: { enabled: true } })
    const admitted = await runStep(test.ctx, test.agent, userStep('帮我审查一下架构'))
    expect(admitted).toHaveLength(1)
    const progress = test.session.ownEvents()
      .filter(event => (event as { type: string }).type === 'xingchen/dispatch-progress')
      .map(event => (event as { data: { state?: string; text?: string } }).data)
    expect(progress).toEqual([expect.objectContaining({ state: 'failed', text: 'peer unreachable' })])

    const plain = a2aStub({}, ['claude-code'])
    plain.send.mockRejectedValueOnce('peer unreachable')
    const second = await harness(plain, 'a2a', { autoRoute: { enabled: true } })
    await runStep(second.ctx, second.agent, userStep('帮我审查一下架构'))
    const texts = second.session.ownEvents()
      .filter(event => (event as { type: string }).type === 'xingchen/dispatch-progress')
      .map(event => (event as { data: { text?: string } }).data.text)
    expect(texts).toEqual(['peer unreachable'])
  })

  it('席位失败时把用户消息留给启明，并记下失败', async () => {
    const ctx = new Context()
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(CommandRuntime)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolExecutor)
    await ctx.plugin(AgentRegistry)
    ctx.provide('a2a', a2aStub() as never)
    ctx.provide('subagents', {
      startActivation: vi.fn(() => Promise.resolve({
        result: Promise.resolve({ stopReason: 'error', output: [] }),
        dispose: vi.fn(() => Promise.resolve()),
      })),
    } as never)
    const plugin = await ctx.plugin(xingchen, { autoRoute: { enabled: true } })
    disposers.push(async () => { await plugin.dispose() })
    const { agent, session } = await stubAgent(ctx, `xingchen-auto-fail-${Math.random()}`)
    ctx.agents.enter(agent)
    await ctx.agents.announce(agent, 'startup')
    const admitted = await runStep(ctx, agent, userStep('这个 bug 崩溃了，帮我复现根因'))
    expect(admitted).toHaveLength(1)
    expect(seatReplies(session)).toEqual([])
    const failed = session.ownEvents()
      .filter(event => (event as { type: string }).type === 'xingchen/dispatch-progress')
      .map(event => (event as { data: { state?: string } }).data.state)
    expect(failed).toEqual(['failed'])
  })

  it('席位以未完成状态收尾时同样留给启明', async () => {
    const stub = a2aStub({ text: '对端挂了', state: 'TASK_STATE_FAILED' }, ['claude-code'])
    const test = await harness(stub, 'a2a', { autoRoute: { enabled: true } })
    const admitted = await runStep(test.ctx, test.agent, userStep('帮我审查一下架构'))
    expect(admitted).toHaveLength(1)
    expect(seatReplies(test.session)).toEqual([])
  })

  it('只路由一轮里的第一步，后续步骤与既有会话不重复派发', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    await runStep(test.ctx, test.agent, { ...userStep('这个 bug 崩溃了，帮我复现根因'), turn: 2 })
    await runStep(test.ctx, test.agent, { ...userStep('这个 bug 崩溃了，帮我复现根因'), step: 2 })
    expect(test.subagents.startActivation).not.toHaveBeenCalled()
  })
})

describe('自动路由的系统提示词段落', () => {
  it('开启时告诉路由代理直接转述席位回答', async () => {
    const test = await harness(a2aStub(), 'auto', { autoRoute: { enabled: true } })
    const assembled = await test.ctx.systemPrompt.assemble({
      session: test.session,
    })
    expect(JSON.stringify(assembled)).toContain('自动路由已开启')
  })

  it('未开启时只给出既有的委派纪律', async () => {
    const test = await harness(a2aStub(), 'auto')
    const assembled = await test.ctx.systemPrompt.assemble({
      session: test.session,
    })
    expect(JSON.stringify(assembled)).not.toContain('自动路由已开启')
  })
})
