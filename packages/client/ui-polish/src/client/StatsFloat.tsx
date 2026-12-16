// Session stats float: a composer.dock contribution that positions itself
// with `position: fixed` at the viewport's bottom-right, so it never overlaps
// the conversation header or input. Durable figures ride the sessionStats and
// tokenUsage projections (the window fold below is only the fallback for
// assemblies without the sessionStats unit). Collapsed by default to a compact
// cost capsule; clicking expands the full readout: total cost, the month's
// spend against the budget, the current session's token timeline, per-session
// tokens and cost, per-model shares, and the host process's CPU and memory.

import { memo, useEffect, useMemo, useState } from 'react'
import type { PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: merges the chat target into ConversationViewSnapshotMap and the
// session hooks (useSession/useProjection/useSessions/useWorkspaces) into dock
// slot props.
import type { ChatNode, ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: merges the sessionStats key into SessionProjectionMap for useProjection.
import type {} from '@deepseek-ai/dsh-session-stats/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TokenUsageProjection } from '@deepseek-ai/dsh-token-meter/client'
import type { ProcessStats } from '../types.ts'
import { budgetStatus, monthlySpend } from './budget.ts'
import {
  accumulateCost,
  billedInputTokens,
  costBreakdown,
  formatCost,
  type CostTotals,
  type RateCardData,
} from './cost.ts'
import { buildTimeline, spanLabel } from './stats-timeline.ts'
import { sessionUsageRows, withSubagentSessions, type UsageRow, type WatchedUsage } from './session-usage.ts'
import type { createBudgetRowStore } from './settings-store.ts'
import css from './StatsFloat.module.css'

/** Poll interval for the runtime readout while the card is expanded. */
const RUNTIME_POLL_MS = 2_000

/** Locale keys labelling one bucket width. */
const SPAN_KEYS = {
  minute: 'stats.timelineSpanMinute',
  hour: 'stats.timelineSpanHour',
  day: 'stats.timelineSpanDay',
} as const

/** Compact token count: 517 / 12.2K / 517K / 1.2M (one decimal under three digits). */
export function formatTokens(n: number): string {
  const scaled = (v: number): string =>
    v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10)
  if (n < 1_000) return String(n)
  if (n < 1_000_000) return `${scaled(n / 1_000)}K`
  return `${scaled(n / 1_000_000)}M`
}

/** Compact duration: 45.2s under a minute, 2m42s from there on. */
export function formatDuration(ms: number): string {
  const s = ms / 1_000
  if (s < 60) return `${Math.round(s * 10) / 10}s`
  const whole = Math.round(s)
  return `${Math.floor(whole / 60)}m${whole % 60}s`
}

/** Compact throughput: 152 / 12.4 tok/s (one decimal under ten). */
export function formatTokensPerSecond(rate: number): string {
  return `${rate >= 10 ? Math.round(rate) : Math.round(rate * 10) / 10} tok/s`
}

/** Compact byte size: 512 B / 12.3 MB / 1.4 GB. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${Math.round(value * 10) / 10} ${units[unit] as string}`
}

/** Compact uptime: 42s / 7m / 2h15m. */
export function formatUptime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m`
  return `${Math.floor(seconds / 3_600)}h${Math.floor(seconds % 3_600 / 60)}m`
}

/** Cache-hit share of prompt-side input over the whole durable log. */
function cacheHitPercent(usage: TokenUsageProjection): number | null {
  const denominator = billedInputTokens(usage)
  return denominator === 0 ? null : Math.round(usage.cacheReadTokens / denominator * 100)
}

/** One assistant node's provider-reported usage, field names per dsh-llm TokenUsage. */
interface NodeUsageLike {
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
}

/** Normalize one assistant node's usage into the projection bucket shape. */
function projectionFromNodeUsage(usage: unknown): TokenUsageProjection | null {
  if (typeof usage !== 'object' || usage === null) return null
  const raw = usage as NodeUsageLike
  const num = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
  const uncached = num(raw.inputTokens)
  const output = num(raw.outputTokens)
  const cacheRead = num(raw.cacheReadTokens)
  const cacheWrite = num(raw.cacheWriteTokens)
  if (uncached + output + cacheRead + cacheWrite === 0) return null
  return { uncachedInputTokens: uncached, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite }
}

/** One cost-attributable assistant message: usage, model, and settled time. */
export interface MessageCostInput {
  usage: TokenUsageProjection
  model: string
  /** Unix epoch ms when the message settled (drives time-tiered pricing). */
  at: number
}

/**
 * Cost-attributable messages over the settled assistant nodes in the window.
 * Each finalized message carries its own provider usage, model, and settle
 * time, so a session that switched models or crossed a peak/off-peak boundary
 * bills each step at its own rate. Nodes without a model or without usage are
 * skipped; the caller falls back to the durable projection when nothing is
 * attributable.
 * @param nodes - the conversation's settled assistant-step nodes.
 * @returns per-message cost inputs; empty when no node carries both.
 */
export function messageCosts(nodes: readonly ChatNode[]): MessageCostInput[] {
  const messages: MessageCostInput[] = []
  // 折叠读的是各包自己的节点类型与字段集，跨包共享需要 ui-chat 的运行时导出与 ui-polish 的运行时依赖边。
  /* jscpd:ignore-start */
  for (const node of nodes) {
    if (node.kind !== 'assistant-step') continue
    const final = node.data.finalNode
    if (final === undefined) continue
    const model = final.requestConfig?.model
    if (model === undefined) continue
    const usage = projectionFromNodeUsage(final.usage ?? node.data.usage)
    if (usage === null) continue
    messages.push({ usage, model, at: final.time })
  }
  return messages
}

/** Session list rows addressed by id, as the list store keeps them. */
export type WorkspaceSessionRows = Readonly<Record<string, UsageRow | undefined>>

/** The empty bucket total a workspace sum starts from. */
const ZERO_USAGE: TokenUsageProjection = {
  uncachedInputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

/** Whether one usage value reports any billable activity at all. */
function billed(usage: TokenUsageProjection): boolean {
  return billedInputTokens(usage) > 0 || usage.outputTokens > 0
}

/**
 * Sum the tokens every session in one workspace reports.
 *
 * A watched session supplies its live projection, which is newer than the row
 * the list last carried; every other session contributes the value its row
 * holds. Sessions whose projection reports no billable activity are skipped
 * rather than counted as empty contributors.
 * @param sessionIds - the workspace's session ids.
 * @param rows - the session list's rows.
 * @param watched - the session on screen.
 * @returns the summed buckets and the number of sessions that contributed.
 */
export function workspaceUsage(
  sessionIds: readonly SessionId[],
  rows: WorkspaceSessionRows,
  watched: WatchedUsage,
): { usage: TokenUsageProjection; sessions: number } {
  let usage = ZERO_USAGE
  let sessions = 0
  for (const id of sessionIds) {
    const reported = watched.sessionId === id
      ? watched.usage ?? rows[id]?.projectionValues?.tokenUsage
      : rows[id]?.projectionValues?.tokenUsage
    if (reported === undefined || !billed(reported)) continue
    usage = {
      uncachedInputTokens: usage.uncachedInputTokens + reported.uncachedInputTokens,
      outputTokens: usage.outputTokens + reported.outputTokens,
      cacheReadTokens: usage.cacheReadTokens + reported.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens + reported.cacheWriteTokens,
    }
    sessions += 1
  }
  return { usage, sessions }
}

/**
 * Price every session in one workspace.
 *
 * A session whose settled messages this client holds is priced message by
 * message — each at its own model's rate and its own settle time — while every
 * other session is priced from the buckets its projection reports at the
 * card's default rate: the wire projection carries totals per bucket, with no
 * model attribution to price it more exactly. Per-model subtotals survive only
 * when a single session contributed, because a total that mixes both pricing
 * paths attributes nothing.
 * @param sessionIds - the workspace's session ids.
 * @param rows - the session list's rows.
 * @param watched - the session on screen.
 * @param at - the instant an estimate is billed at.
 * @param card - the rate card pricing the workspace.
 * @returns summed buckets, total, and per-model subtotals when one session contributed.
 */
export function workspaceCost(
  sessionIds: readonly SessionId[],
  rows: WorkspaceSessionRows,
  watched: WatchedUsage,
  at: number,
  card: RateCardData,
): CostTotals {
  let input = 0
  let cache = 0
  let output = 0
  let contributors = 0
  let models: CostTotals['models'] = []
  for (const id of sessionIds) {
    if (watched.sessionId === id && watched.totals !== undefined) {
      input += watched.totals.input
      cache += watched.totals.cache
      output += watched.totals.output
      models = watched.totals.models
      contributors += 1
      continue
    }
    const reported = watched.sessionId === id
      ? watched.usage ?? rows[id]?.projectionValues?.tokenUsage
      : rows[id]?.projectionValues?.tokenUsage
    if (reported === undefined || !billed(reported)) continue
    const parts = costBreakdown(reported, 'default', at, card)
    input += parts.input
    cache += parts.cache
    output += parts.output
    contributors += 1
  }
  return {
    input,
    cache,
    output,
    total: input + cache + output,
    models: contributors === 1 ? models : [],
  }
}
/** Window-scoped fallback totals (only when the sessionStats projection is absent). */
interface WindowStats {
  turns: number
  steps: number
  llmMs: number
  toolMs: number
  ttftMs: number
  ttftSteps: number
}

function windowStats(chat: ChatSnapshot | undefined): WindowStats {
  const turns = new Set<number>()
  let steps = 0
  let llmMs = 0
  let toolMs = 0
  if (chat === undefined) return { turns: 0, steps: 0, llmMs: 0, toolMs: 0, ttftMs: 0, ttftSteps: 0 }
  /* jscpd:ignore-start */
  const addTools = (root: ChatNode<'tool-call'>['data']['root']): void => {
    if ('kind' in root && root.kind === 'tool-result' && root.callTime !== null) toolMs += Math.max(0, root.time - root.callTime)
    for (const sub of root.subCalls) addTools(sub)
  }
  for (const key of chat.order) {
    const node = chat.nodes.get(key)
    if (node === undefined) continue
    if (node.kind === 'tool-call') {
      addTools((node as ChatNode<'tool-call'>).data.root)
      continue
    }
    if (node.kind !== 'assistant-step') continue
    const assistant = node as ChatNode<'assistant-step'>
    const final = assistant.data.finalNode
    if (final === undefined) continue
    turns.add(final.turn)
    steps += 1
    if (assistant.location.kind === 'step') {
      const start = assistant.location.step.start
      if (start !== undefined) llmMs += Math.max(0, final.time - start.time)
    }
  }
  /* jscpd:ignore-end */
  return { turns: turns.size, steps, llmMs, toolMs, ttftMs: 0, ttftSteps: 0 }
}

/** Full component props: dock standard hooks + the ui-polish locale seat, budget store, and rate card. */
export type StatsFloatProps = PropsRuntime<'conversation.composer.dock'> & PropsLocale<'ui-polish'>
  & PropsStore<ReturnType<typeof createBudgetRowStore>>
  & {
    /** The rate card pricing the float (the user card, or the built-in seed). */
    card: RateCardData
  }

export const StatsFloat = memo(function StatsFloat({
  useConversation, useProjection, useSessions, useWorkspaces, useStore, sessionId, t, card,
}: StatsFloatProps) {
  const [expanded, setExpanded] = useState(false)
  const [runtime, setRuntime] = useState<ProcessStats | null>(null)
  const [runtimeFailed, setRuntimeFailed] = useState(false)
  const budget = useStore(s => s.budget)
  // Runtime readout: poll while expanded, stop (and abort) on collapse.
  useEffect(() => {
    if (!expanded) return
    const controller = new AbortController()
    const poll = async (): Promise<void> => {
      try {
        const response = await fetch('/stats/process', { signal: controller.signal })
        if (!response.ok) throw /* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(`ui-polish: stats HTTP ${response.status}`)
        setRuntime(await response.json() as ProcessStats)
        setRuntimeFailed(false)
      } catch {
        // An aborted poll belongs to a collapsed card and reports nothing.
        if (!controller.signal.aborted) setRuntimeFailed(true)
      }
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, RUNTIME_POLL_MS)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [expanded])
  const chat = useConversation(s => s.views.get('chat'))
  const usage = useProjection('tokenUsage')
  const projected = useProjection('sessionStats')
  const stats = useMemo(
    () => projected ?? windowStats(chat),
    [projected, chat],
  )
  // Scope: the card answers for the whole workspace, not for whichever
  // sessions happen to be loaded. Every session the workspace holds reports
  // its tokens through the list row the host projects; the session on screen
  // reports its live projection instead, which is newer than its row.
  const rows = useSessions(s => s.byId)
  const catalogs = useSessions(s => s.projectionsBySession)
  const workspaceSessionIds = useWorkspaces(s =>
    s.items.find(workspace => workspace.sessionIds.includes(sessionId))?.sessionIds)
  // Workspace membership lists only attached Sessions. A subagent owns its own
  // Session and often never enters that list, so the card's scope follows each
  // root's catalog and listed child rows as well.
  const scopeIds = useMemo(
    () => withSubagentSessions(workspaceSessionIds ?? [sessionId], rows, catalogs),
    [workspaceSessionIds, sessionId, rows, catalogs],
  )
  // Cost prices the session on screen message by message (each at its own
  // model's rate and settle time) and the rest from the totals they report.
  const messages = useMemo(() => {
    if (chat === undefined) return []
    const nodes: ChatNode[] = []
    for (const key of chat.order) {
      const node = chat.nodes.get(key)
      if (node !== undefined) nodes.push(node as ChatNode)
    }
    return messageCosts(nodes)
  }, [chat])
  const watched: WatchedUsage = {
    sessionId,
    ...usage === undefined ? {} : { usage },
    ...messages.length === 0 ? {} : { totals: accumulateCost(messages, card) },
  }
  const reported = workspaceUsage(scopeIds, rows, watched)
  const groups: string[] = []
  if (stats.steps > 0) {
    groups.push(t('stats.counts', { turns: stats.turns, steps: stats.steps }))
    const durations: string[] = []
    if (stats.llmMs > 0) durations.push(t('stats.llm', { duration: formatDuration(stats.llmMs) }))
    if (stats.toolMs > 0) durations.push(t('stats.toolCall', { duration: formatDuration(stats.toolMs) }))
    if (durations.length > 0) groups.push(durations.join(' · '))
    const speeds: string[] = []
    if (stats.ttftSteps > 0) {
      speeds.push(t('stats.ttftAverage', { duration: formatDuration(stats.ttftMs / stats.ttftSteps) }))
    }
    if (speeds.length > 0) groups.push(speeds.join(' · '))
  }
  if (billedInputTokens(reported.usage) > 0 || reported.usage.outputTokens > 0) {
    const cacheHit = cacheHitPercent(reported.usage)
    if (cacheHit !== null) groups.push(t('stats.cacheHit', { percent: cacheHit }))
    groups.push(t('stats.tokens', {
      input: formatTokens(billedInputTokens(reported.usage)),
      output: formatTokens(reported.usage.outputTokens),
    }))
    if (reported.sessions > 1) groups.push(t('stats.workspace', { sessions: reported.sessions }))
  }
  // Cost covers the same expanded scope. The row stays hidden at a sub-cent
  // bill, so a fresh or failed workspace gains no noise.
  const totals = workspaceCost(scopeIds, rows, watched, Date.now(), card)
  const label = formatCost(totals.total)
  const costDisplay: { totals: CostTotals; label: string } | null = label === '¥0.00' ? null : { totals, label }
  if (groups.length === 0 && costDisplay === null) return null
  const now = Date.now()
  const timeline = buildTimeline(messages, now, card)
  const sessionUsages = sessionUsageRows(scopeIds, rows, watched, now, card)
  const budgetView = budgetStatus(monthlySpend(scopeIds, rows, watched, messages, now, card), budget)
  const budgetShown = budgetView.budget !== null || formatCost(budgetView.spent) !== '¥0.00'
  // Three visual tiers: total cost leads, token/cache figures follow, and the
  // per-model split reads as labelled rows.
  const tokenChips: { key: 'stats.tokensTotal' | 'stats.input' | 'stats.output' | 'stats.cache'; value: string }[] = [
    {
      key: 'stats.tokensTotal' as const,
      value: formatTokens(billedInputTokens(reported.usage) + reported.usage.outputTokens),
    },
    { key: 'stats.input' as const, value: formatTokens(billedInputTokens(reported.usage)) },
    { key: 'stats.output' as const, value: formatTokens(reported.usage.outputTokens) },
    { key: 'stats.cache' as const, value: formatTokens(reported.usage.cacheReadTokens) },
  ].filter(chip => chip.value !== '0')
  const BAR_CLASS = { input: css.bar_input, cache: css.bar_cache, output: css.bar_output } as const
  const DOT_CLASS = { input: css.dot_input, cache: css.dot_cache, output: css.dot_output } as const
  const bucketTotal = costDisplay === null
    ? 0
    : costDisplay.totals.input + costDisplay.totals.cache + costDisplay.totals.output
  const bucketShares = costDisplay === null || bucketTotal <= 0
    ? []
    : ([
      { key: 'stats.input' as const, cost: costDisplay.totals.input, kind: 'input' as const },
      { key: 'stats.cache' as const, cost: costDisplay.totals.cache, kind: 'cache' as const },
      { key: 'stats.output' as const, cost: costDisplay.totals.output, kind: 'output' as const },
    ]).filter(share => share.cost > 0)
  const modelTotal = costDisplay === null
    ? 0
    : costDisplay.totals.models.reduce((sum, entry) => sum + entry.cost, 0)
  // Timeline bars: one bar per bucket, height proportional to its token total.
  const timelineMax = timeline === null
    ? 1
    : Math.max(1, ...timeline.buckets.map(bucket => bucket.tokens))
  const timelineTokens = timeline === null
    ? 0
    : timeline.buckets.reduce((sum, bucket) => sum + bucket.tokens, 0)
  const timelineCost = timeline === null
    ? 0
    : timeline.buckets.reduce((sum, bucket) => sum + bucket.cost, 0)
  const span = timeline === null ? null : spanLabel(timeline.span)
  const firstChip = tokenChips[0]
  const capsuleValue = costDisplay?.label ?? (firstChip === undefined ? groups[0] : `${t(firstChip.key)} ${firstChip.value}`)
  const sessionSuffix = reported.sessions > 1 ? ` · ${t('stats.workspace', { sessions: reported.sessions })}` : ''
  const budgetFillClass = budgetView.over ? css.budgetOver : ''
  const bucketHeight = (tokens: number): number => (tokens === 0 ? 0 : Math.max(4, Math.round(tokens / timelineMax * 100)))
  return (
    <div
      className={css.root}
      data-ui-polish-stats=""
      data-expanded={expanded}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      title={expanded ? undefined : t('stats.expand')}
      onClick={() => { setExpanded(value => !value) }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setExpanded(value => !value)
        }
      }}
    >
      {!expanded
        ? (
          <span className={css.capsule}>
            {/* Without a billable cost the capsule leads with the first token
                figure instead of an empty hero; either way the remaining
                figures follow as labelled pairs. */}
            <span className={css.capsuleValue}>
              {capsuleValue}
            </span>
            {costDisplay !== null && tokenChips.length > 0 && (
              <span className={css.capsuleMeta}>{tokenChips.map(chip => `${t(chip.key)} ${chip.value}`).join(' / ')}</span>
            )}
          </span>
        )
        : (
          <>
            <div className={css.head}>
              <span className={css.title}>{t('stats.title')}{sessionSuffix}</span>
              <span className={css.headHint}>{t('stats.collapse')}</span>
            </div>
            {costDisplay !== null && (
              <div className={css.hero}>
                <span className={css.heroValue}>{costDisplay.label}</span>
                <span className={css.heroLabel}>{t('stats.total')}</span>
              </div>
            )}
            {bucketShares.length > 0 && (
              <>
                <div className={css.bar} aria-hidden>
                  {bucketShares.map(share => (
                    <span
                      key={share.kind}
                      className={`${css.barSeg} ${BAR_CLASS[share.kind]}`}
                      style={{ flexGrow: share.cost }}
                    />
                  ))}
                </div>
                <ul className={css.legend}>
                  {bucketShares.map(share => (
                    <li key={share.kind} className={css.legendItem}>
                      <span className={`${css.dot} ${DOT_CLASS[share.kind]}`} aria-hidden />
                      <span className={css.legendLabel}>{t(share.key)}</span>
                      <span className={css.legendValue}>{formatCost(share.cost)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {tokenChips.length > 0 && (
              <div className={css.chips}>
                {tokenChips.map(chip => (
                  <span key={chip.key} className={css.chip}>
                    <span className={css.chipLabel}>{t(chip.key)}</span>
                    <span className={css.chipValue}>{chip.value}</span>
                  </span>
                ))}
              </div>
            )}
            {budgetShown && (
              <div className={css.budget}>
                <div className={css.budgetHead}>
                  <span>{t('stats.monthly', { cost: formatCost(budgetView.spent) })}</span>
                  {budgetView.budget !== null && (
                    <span>{t('stats.budget', { budget: formatCost(budgetView.budget) })}</span>
                  )}
                </div>
                {budgetView.ratio !== null && (
                  <div className={css.budgetBar} aria-hidden>
                    <span
                      className={`${css.budgetFill} ${budgetFillClass}`}
                      style={{ width: `${Math.min(100, Math.round(budgetView.ratio * 100))}%` }}
                    />
                  </div>
                )}
                {budgetView.over && budgetView.budget !== null && (
                  <div className={css.budgetWarn}>
                    {t('stats.budgetOver', { over: formatCost(budgetView.spent - budgetView.budget) })}
                  </div>
                )}
              </div>
            )}
            {timeline !== null && span !== null && (
              <div className={css.section}>
                <div className={css.sectionTitle}>{t('stats.timeline')}</div>
                <div className={css.timelineBars} aria-hidden>
                  {timeline.buckets.map(bucket => (
                    <span
                      key={bucket.start}
                      className={css.timelineBar}
                      style={{ height: `${bucketHeight(bucket.tokens)}%` }}
                    />
                  ))}
                </div>
                <div className={css.sectionMeta}>
                  <span>{t(SPAN_KEYS[span.unit], { count: span.count })}</span>
                  <span>{t('stats.timelineSummary', { tokens: formatTokens(timelineTokens), cost: formatCost(timelineCost) })}</span>
                </div>
              </div>
            )}
            {sessionUsages.length > 1 && (
              <div className={css.section}>
                <div className={css.sectionTitle}>{t('stats.sessions')}</div>
                <ul className={css.sessionList}>
                  {sessionUsages.map(row => (
                    <li key={row.sessionId} className={css.sessionRow}>
                      <span className={css.sessionName} title={row.title}>{row.title}</span>
                      {row.current && <span className={css.currentTag}>{t('stats.currentSession')}</span>}
                      <span className={css.sessionTokens}>{formatTokens(row.tokens)}</span>
                      <span className={css.sessionCost}>{formatCost(row.cost)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {costDisplay !== null && costDisplay.totals.models.length > 0 && modelTotal > 0 && (
              <div className={css.models}>
                <span className={css.modelsTitle}>{t('stats.models')}</span>
                {costDisplay.totals.models.map(entry => (
                  <div key={entry.model} className={css.modelRow}>
                    <span className={css.modelName} title={entry.model}>{entry.model}</span>
                    <span className={css.modelShare} aria-hidden>
                      <span className={css.modelShareFill} style={{ width: `${Math.round(entry.cost / modelTotal * 100)}%` }} />
                    </span>
                    <span className={css.modelCost}>{formatCost(entry.cost)}</span>
                  </div>
                ))}
              </div>
            )}
            {groups.length > 0 && (
              <div className={css.meta}>
                {groups.map(group => <span key={group} className={css.metaItem}>{group}</span>)}
              </div>
            )}
            {(runtime !== null || runtimeFailed) && (
              <div className={css.section}>
                <div className={css.sectionTitle}>{t('stats.process')}</div>
                {runtimeFailed && <div className={css.runtimeError}>{t('stats.processError')}</div>}
                {runtime !== null && (
                  <div className={css.runtimeGrid}>
                    <span className={css.runtimeLabel}>{t('stats.processCpu')}</span>
                    <span className={css.runtimeValue}>{t('stats.percentValue', { percent: Math.round(runtime.cpuPercent) })}</span>
                    <span className={css.runtimeLabel}>{t('stats.processMemory')}</span>
                    <span className={css.runtimeValue}>{formatBytes(runtime.rssBytes)}</span>
                    <span className={css.runtimeLabel}>{t('stats.processUptime')}</span>
                    <span className={css.runtimeValue}>{formatUptime(runtime.uptimeSeconds)}</span>
                    <span className={css.runtimeLabel}>{t('stats.systemLoad')}</span>
                    <span className={css.runtimeValue}>
                      {t('stats.systemLoadValue', {
                        load: runtime.system.load1.toFixed(2),
                        cores: runtime.system.cpuCount,
                      })}
                    </span>
                    <span className={css.runtimeLabel}>{t('stats.systemMemory')}</span>
                    <span className={css.runtimeValue}>
                      {t('stats.memoryValue', {
                        used: formatBytes(runtime.system.totalMemBytes - runtime.system.freeMemBytes),
                        total: formatBytes(runtime.system.totalMemBytes),
                      })}
                    </span>
                  </div>
                )}
              </div>
            )}
          </>
        )}
    </div>
  )
})
