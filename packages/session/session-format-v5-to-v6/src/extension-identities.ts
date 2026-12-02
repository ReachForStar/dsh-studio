/** Fixed V6 event vocabulary and namespaced historical opaque events. */

import type { SessionFormatEvent } from '@deepseek-ai/dsh-session-format'

// This historical list must not inherit additions or removals from the current Session event list.
/* jscpd:ignore-start */
/** First-party event names understood by the released V6 reader, independent of the installed writer. */
export const RELEASED_V5_EVENT_TYPES: ReadonlySet<string> = new Set([
  'action-cards/decision',
  'agent-preset/selected',
  'agent/inbox/spliced',
  'approval/asked',
  'approval/decided',
  'approval/full-access',
  'approval/policy',
  'assistant/attempt',
  'assistant/message',
  'assistant/peer-message',
  'command/done',
  'command/run',
  'compaction/end',
  'compaction/prune',
  'compaction/start',
  'compaction/summary',
  'deliverables/presented',
  'developer/message',
  'feedback/message-delete',
  'feedback/message-put',
  'feedback/record',
  'followup/suggestions',
  'goal/change',
  'hook/invoked',
  'hook/result',
  'image/offload',
  'job/registered',
  'job/settled',
  'llm/retry',
  'llm/retry-started',
  'model/selection',
  'permission/preset',
  'plan/mode',
  'request/context',
  'request/header',
  'sandbox/mode',
  'schedule/change',
  'session-log-deepseek/delivery-accepted',
  'session/end-seed',
  'session/label',
  'session/title',
  'session/title-llm-request',
  'session/title-llm-usage',
  'speculation/outcome',
  'speculation/proposal',
  'step/end',
  'step/start',
  'subagent/catalog',
  'subagent/descriptor',
  'subagent/model-selection-policy',
  'system/message',
  'team/member',
  'team/message/delivered',
  'team/message/queued',
  'team/mode',
  'team/task',
  'todo/write',
  'tool-workflow/agent-end',
  'tool-workflow/agent-start',
  'tool-workflow/run-end',
  'tool-workflow/run-start',
  'tool/batch-summary',
  'tool/call',
  'tool/ptc-dispatch',
  'tool/ptc-dispatch-start',
  'tool/result',
  'turn/end',
  'turn/start',
  'user/message',
  'virtual-model/state',
  'web/deepseek-search-llm-request',
  'working-directory/change',
  'workspace-root/change',
  'workspace/changes',
  'xingchen/dispatch-progress',
])
/* jscpd:ignore-end */

/**
 * Keep unknown ignorable events opaque after header promotion.
 * @param event - original V5 event; this incoming identity conversion is applied once.
 * @returns the same event or an ignorable namespaced event retaining its payload and coordinates.
 */
export function namespaceV5OpaqueEvent(event: SessionFormatEvent): SessionFormatEvent {
  return event['ignorable'] === true && !RELEASED_V5_EVENT_TYPES.has(event.type) && !event.type.startsWith('plugin:')
    ? { ...event, type: `plugin:${event.type}`, ignorable: true }
    : event
}
