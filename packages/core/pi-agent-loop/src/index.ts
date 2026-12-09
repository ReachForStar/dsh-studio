/**
 * The Pi agent-loop plugin: registers a second {@link AgentFactory} under the
 * `pi` backend so a session created with `meta.backend: 'pi'` is driven by the
 * Pi coding-agent runtime instead of the default dsh React loop.
 *
 * Stage-2 POC scope:
 * - Pi drives turns through its own AgentSession (own model + own tools).
 * - dsh still owns session lifecycle and the registry, but Pi turn/step events
 *   are NOT written back into the dsh session log yet (stage 3).
 * - resume is a fresh Pi session; persisting/reloading Pi history is deferred.
 *
 * @module dsh-pi-agent-loop
 */

import { Context, Service } from '@deepseek-ai/cordis'
import type {
  AgentFactory,
  AgentHandle,
  CreateAgentFromDataOptions,
  CreateAgentOptions,
  ResumeAgentOptions,
} from '@deepseek-ai/dsh-agent'
import { modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent'
import type { ModelSelectionProjectionState } from '@deepseek-ai/dsh-agent'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { SessionData } from '@deepseek-ai/dsh-session-data'
import { SessionPreparation } from '@deepseek-ai/dsh-session-store'
import { PiLoopAgent } from './agent.ts'
import { openPiSession } from './pi-session.ts'
import type { OpenedPiSession, PiProviderConfig } from './pi-session.ts'

/** Factory for opening one Pi session; injectable for tests. */
export type OpenPiSession = (options: {
  /** Working directory the Pi session's file tools resolve against. */
  cwd: string
  /** Pi provider id the session's model route selects. */
  provider?: string
  /** Model id within the selected provider. */
  modelId?: string
  /** Gateways registered into the Pi runtime before model selection. */
  providers?: readonly PiProviderConfig[]
}) => Promise<OpenedPiSession>

/** Configuration for the Pi agent loop. */
export interface PiLoopConfig {
  /** Replace the real Pi session opener (test seam). */
  openSession?: OpenPiSession
  /** OpenAI-compatible gateways registered into Pi before model selection. */
  providers?: readonly PiProviderConfig[]
  /**
   * The Pi model route every session uses. When set, it wins over dsh's
   * `agentOptions.provider/model` (whose provider names dsh adapters, not Pi
   * providers); omit to fall back to dsh's selection.
   */
  model?: {
    /** Pi provider id of the fixed route. */
    readonly provider: string
    /** Model id within that provider. */
    readonly modelId: string
  }
}

/**
 * The `pi` agent factory. Mount it alongside the default loop; it registers
 * itself under the `pi` backend via {@link AgentRegistry.setFactory}.
 */
export class PiLoop extends Service implements AgentFactory {
  static inject = ['agents', 'sessions', 'sessionProjections', 'sessionData']

  /** Model-selection projection reader shared by every Pi-driven Session. */
  private modelProjectionHandle!: ProjectionHandle<ModelSelectionProjectionState>
  private readonly openSession: OpenPiSession
  private readonly providers: readonly PiProviderConfig[]
  private readonly model: { readonly provider: string; readonly modelId: string } | undefined

  constructor(ctx: Context, config: PiLoopConfig = {}) {
    super(ctx, 'piAgentLoop')
    this.openSession = config.openSession ?? openPiSession
    this.providers = config.providers ?? []
    this.model = config.model
    ctx.effect(() => ctx.agents.setFactory(this, 'pi'), 'piAgentLoop.setFactory()')
  }

  protected async [Service.init](): Promise<void> {
    this.modelProjectionHandle = await this.ctx.sessionProjections.register(modelSelectionProjectionDefinition)
  }

  async createAgent(_ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle> {
    return this.launch(options.sessionId, {
      ...options.agentOptions === undefined ? {} : { agentOptions: options.agentOptions },
      ...options.setup === undefined ? {} : { setup: options.setup },
    }, 'startup', () => this.ctx.sessionData.create(options.sessionId, options.meta, {
      ...options.seed === undefined ? {} : { seed: options.seed },
      ...options.inheritedEventCount === undefined ? {} : { inheritedEventCount: options.inheritedEventCount },
      ...options.signal === undefined ? {} : { signal: options.signal },
    }))
  }

  async resume(_ownerCtx: Context, options: ResumeAgentOptions): Promise<AgentHandle> {
    // A pi session's dsh log lives in persistence; resume must rehydrate its
    // history and header cwd like the dsh loop does, otherwise the reopened
    // session loses every prior message and falls back to process.cwd.
    return this.launch(options.resumeSessionId, {
      ...options.agentOptions === undefined ? {} : { agentOptions: options.agentOptions },
      ...options.setup === undefined ? {} : { setup: options.setup },
    }, 'resume', () => this.ctx.sessionData.open(options.resumeSessionId, { mode: 'write' }))
  }

  async createFromData(_ownerCtx: Context, data: SessionData, options: CreateAgentFromDataOptions): Promise<AgentHandle> {
    const source = options.mode === 'create' ? 'startup' : 'resume'
    return this.launch(data.header.id, {
      ...options.agentOptions === undefined ? {} : { agentOptions: options.agentOptions },
      ...options.setup === undefined ? {} : { setup: options.setup },
    }, source, () => Promise.resolve(data))
  }

  /**
   * Prepare the dsh session over caller-owned data, open one Pi session, and
   * publish. The data provider owns storage: the persistence backend's
   * `session/event` listener stores live appends, so Pi needs no second sink.
   * @param sessionId - identity of the Session to prepare.
   * @param options - agent options and optional setup.
   * @param source - creation source reported to the agent registry.
   * @param acquire - opens or creates the writable Session data.
   * @returns the published handle.
   */
  private async launch(
    sessionId: SessionId,
    options: { readonly agentOptions?: CreateAgentOptions['agentOptions']; readonly setup?: CreateAgentOptions['setup'] },
    source: 'startup' | 'resume',
    acquire: () => Promise<SessionData>,
  ): Promise<AgentHandle> {
    const data = await acquire()
    const cwd = data.header.cwd ?? process.cwd()
    let preparation: SessionPreparation
    try {
      preparation = SessionPreparation.create(this.ctx.sessions.prepare(data, { mode: source === 'startup' ? 'create' : 'restore' }))
      // Store the marker the construction appended before the Session enters the store.
      await data.flush()
    } catch (error: unknown) {
      await data.close().catch(() => {})
      throw error
    }

    const agentProvider = options.agentOptions?.provider
    const agentModel = options.agentOptions?.model
    const route = this.model
      ?? (agentProvider !== undefined && agentModel !== undefined
        ? { provider: agentProvider, modelId: agentModel }
        : undefined)

    let opened: OpenedPiSession
    try {
      opened = await this.openSession({
        cwd,
        ...route === undefined ? {} : { provider: route.provider, modelId: route.modelId },
        providers: this.providers,
      })
    } catch (error: unknown) {
      preparation[Symbol.dispose]()
      await data.close().catch(() => {})
      throw error
    }

    const agent = new PiLoopAgent(
      this.ctx,
      sessionId,
      options.agentOptions ?? {},
      preparation.session,
      opened.session,
      undefined,
      0,
      route,
      () => this.modelProjectionHandle.stateOf(preparation.session),
    )
    const tools = this.ctx.get('tools')
    if (tools !== undefined) {
      agent.registerDshTools(tools)
      agent.registerPiTools(tools)
    }
    return this.publish(agent, opened, options.setup, data, source)
  }

  /** Run setup, publish the dsh session + agent, and return the owned handle. */
  private async publish(
    agent: PiLoopAgent,
    opened: OpenedPiSession,
    setup: CreateAgentOptions['setup'],
    data: SessionData,
    source: 'startup' | 'resume' = 'startup',
  ): Promise<AgentHandle> {
    try {
      const commit = await setup?.(agent.ctx, agent)
      commit?.commit()
    } catch (error: unknown) {
      await agent.dispose()
      opened.dispose()
      await data.close().catch(() => {})
      throw error
    }

    const detachSession = this.ctx.sessions.enter(agent.session)
    const detachAgent = this.ctx.agents.enter(agent)
    this.ctx.sessions.announce(agent.session)
    await this.ctx.agents.announce(agent, source)

    return {
      agent,
      dispose: async () => {
        agent.cancel({ kind: 'disposed' })
        await agent.whenIdle()
        await agent.dispose()
        // Stopping Pi first guarantees no further appends; then drain the
        // remaining events and release the data write path.
        opened.dispose()
        await this.ctx.sessions.flush(agent.session)
        detachAgent()
        detachSession()
        await data.close().catch(() => {})
      },
    }
  }
}

export { PiLoopAgent } from './agent.ts'
export { PiEventTranslator } from './pi-event-translator.ts'
export { adaptDshTool } from './dsh-tool-adapter.ts'
export { adaptPiTool } from './pi-tool-adapter.ts'
export type { AdaptedPiTool } from './dsh-tool-adapter.ts'
export type { PiToolDefinitionLike, PiRunnerLike } from './pi-tool-adapter.ts'
export type { PiAgentSessionLike } from './agent.ts'
export type { OpenPiSessionOptions, OpenedPiSession, PiProviderConfig, PiProviderModelConfig } from './pi-session.ts'

export default PiLoop
