/**
 * Pure types of the Xingchen (星辰) domain: the four star-domain roles, the
 * `xingchen` projection fold state, and the stop-reason view. No host-side
 * value imports. `./types` serves host consumers and `./client` serves client
 * aggregates; both project this single source.
 *
 * @module @reachforstar/dsh-xingchen/types
 */

import type { CommandId } from '@deepseek-ai/dsh-commands/types'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'

/**
 * A star-domain role. `qiming` is the native router agent (this harness's own
 * coding agent); the three specialists are external agents reached through
 * A2A peers.
 */
export type XingchenRoleId = 'qiming' | 'tianquan' | 'yaoguang' | 'tianliang'

/** A specialist role, addressable as an A2A peer. */
export type XingchenSpecialistId = 'tianquan' | 'yaoguang' | 'tianliang'

/**
 * Cropped view of how a turn ended, for the session list's stop-reason
 * label. The `error` detail is deliberately not projected; the full reason
 * stays in the `turn/end` log event.
 */
export type XingchenTurnReason =
  | { readonly kind: 'completed' }
  | { readonly kind: 'aborted'; readonly cause: 'user' | 'parent' | 'hook' | 'disposed' | 'legacy' }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'error' }
  | { readonly kind: 'max-tokens' }
  | { readonly kind: 'interrupted' }

/** Wire value of the `xingchen` projection. */
export interface XingchenProjection {
  /** The role the latest dispatch targeted; null before the first dispatch. */
  lastRole: XingchenRoleId | null
  /** Specialist dispatches this session has logged, from commands or the tool. */
  dispatchCount: number
  /** How the latest turn ended; null before the first turn end. */
  lastTurnReason: XingchenTurnReason | null
}

/** Host fold state; one-to-one with the wire value. */
export type XingchenUnitState = XingchenProjection

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionStateMap {
    /** Xingchen role and stop-reason fold state. */
    xingchen: XingchenUnitState
  }
  interface SessionProjectionMap {
    /** Star-domain routing folded from dispatching commands, the route tool, and turn ends. */
    xingchen: XingchenProjection
  }
}

declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    /**
     * A message a star-domain seat produced for this Session through A2A. It
     * carries no `provider`/`model` because this Session's model did not produce
     * it — the seat ran its own route, which this log does not own and must not
     * bill to this Session's model usage. Readers without this plugin preserve
     * the message, and the kind imposes no validation, replay, or authority
     * requirement.
     * @persistenceAttribution
     */
    'a2a-seat': {
      kind: 'a2a-seat'
      role: XingchenSpecialistId
      agent: string
      skill: string
    }
  }
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * One progress report from a star-domain seat's A2A dispatch: the peer's
     * latest state and cumulative answer text, as its stream or bus events
     * arrive. Log-only: the answer still settles through the driving
     * `tool/result` or `command/done`. `callId` marks the route-tool dispatch,
     * `commandId` the slash-command dispatch; the matching card folds the
     * latest report into its live view.
     */
    'xingchen/dispatch-progress': {
      role: XingchenSpecialistId
      callId?: ToolCallId
      commandId?: CommandId
      agent: string
      skill: string
      mode: 'direct' | 'bus'
      state?: string
      text: string
    }
  }
}
