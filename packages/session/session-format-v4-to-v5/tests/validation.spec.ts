import { describe, expect, it } from 'vitest'
import type {
  SessionFormatArtifact,
  SessionFormatHeader,
  SessionFormatJsonObject,
} from '@deepseek-ai/dsh-session-format'
import {
  assertReleasedV5Header,
  restoreReleasedV5Artifact,
} from '@deepseek-ai/dsh-session-format-v4-to-v5'
import { assertReleasedV5Artifact as assertReleasedV5PhysicalArtifact } from '../src/testing/validation.ts'

const KNOWN = new Set(['turn/start', 'step/start', 'assistant/message', 'tool/call', 'tool/result', 'step/end', 'turn/end', 'user/message', 'session/end-seed'])

function header(overrides: Partial<Record<string, unknown>> = {}): SessionFormatHeader {
  return {
    version: 5,
    id: 'v5-session',
    createdAt: 1,
    isSeeded: false,
    delegationDepth: 0,
    ...overrides,
  }
}

function artifact(events: readonly Record<string, unknown>[], h = header(), inherited = 0): SessionFormatArtifact {
  return {
    header: h,
    inheritedEventCount: inherited,
    events: events as unknown as SessionFormatArtifact['events'],
  }
}

/** One canonical released-v5 turn: call a tool and receive its result. */
function conversation(): Record<string, unknown>[] {
  const message = (
    id: string,
    role: string,
    content: SessionFormatJsonObject[],
    source: SessionFormatJsonObject,
  ): SessionFormatJsonObject => (
    { id, role, content, source }
  )
  return [
    { type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } },
    { type: 'step/start', seq: 1, time: 2, data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message', seq: 2, time: 3, surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: message('assistant-1', 'assistant', [
          { type: 'text', text: 'calling' },
          { type: 'tool-call', id: 'call-1', name: 'bash', arguments: '{}' },
        ], { kind: 'model', provider: 'mock', model: 'mock' }),
        stream: [{ type: 'chunk', time: 3, chunk: { type: 'block-end', index: 1, block: { type: 'tool-call', id: 'call-1', name: 'bash', arguments: '{}' } } }],
      },
    },
    {
      type: 'tool/call', seq: 3, time: 4,
      data: { turn: 1, step: 1, callId: 'call-1', name: 'bash', arguments: '{}' },
    },
    {
      type: 'tool/result', seq: 4, time: 5, surfaceOp: 'append',
      data: {
        turn: 1, step: 1,
        message: { ...message('tool-1', 'tool', [{ type: 'text', text: 'ok' }], { kind: 'tool', callId: 'call-1' }),
          toolCallId: 'call-1', isError: false },
      },
    },
    { type: 'step/end', seq: 5, time: 6, data: { turn: 1, step: 1 } },
    { type: 'turn/end', seq: 6, time: 7, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
}

describe('assertReleasedV5Header', () => {
  it('accepts the minimal and complete header images', () => {
    expect(() => { assertReleasedV5Header(header()) }).not.toThrow()
    expect(() => { assertReleasedV5Header(header({
      cwd: '/work', parentSession: 'parent', origin: 'subagent', agentPreset: 'headless', isSeeded: true,
    })) }).not.toThrow()
  })

  it('refuses malformed headers', () => {
    const malformed: Array<[string, Record<string, unknown>, RegExp]> = [
      ['wrong version', { ...header(), version: 2 }, /expected format v5/],
      ['non-string id', { ...header(), id: 3 }, /id must be a string/],
      ['non-count createdAt', { ...header(), createdAt: 'x' }, /createdAt/],
      ['non-count delegationDepth', { ...header(), delegationDepth: -1 }, /delegationDepth/],
      ['non-boolean isSeeded', { ...header(), isSeeded: 1 }, /isSeeded must be boolean/],
      ['relative cwd', { ...header(), cwd: 'work' }, /cwd must be absolute/],
      ['non-string parentSession', { ...header(), parentSession: 3 }, /parentSession must be a string/],
      ['non-string agentPreset', { ...header(), agentPreset: 3 }, /agentPreset must be a string/],
      ['invalid origin', { ...header(), origin: 'other' }, /origin must be "subagent", "side", or "rewind"/],
      ['invalid backend', { ...header(), backend: 'other' }, /backend must be "dsh" or "pi"/],
    ]
    for (const [name, value, message] of malformed) {
      expect(() => { assertReleasedV5Header(value) }, name).toThrow(message)
    }
  })
})

describe('restoreReleasedV5Artifact', () => {
  it('validates dense envelopes, cuts, and event vocabulary', () => {
    const valid = artifact(conversation())
    expect(restoreReleasedV5Artifact(valid, KNOWN)).toBe(valid)

    expect(() => restoreReleasedV5Artifact(artifact(conversation(), header({ isSeeded: true }), 20), KNOWN))
      .toThrow(/inherited event count exceeds its events/)
    expect(() => restoreReleasedV5Artifact(artifact([
      { type: 'session/end-seed', seq: 0, time: 1, data: { inherited: true } },
    ], header(), 0), KNOWN))
      .toThrow(/format v5 unseeded Session contains an inherited end-seed marker/)
    expect(() => restoreReleasedV5Artifact(artifact(conversation(), header(), 1), KNOWN))
      .toThrow(/unseeded format v5 Session has inherited events/)
  })

  it('retains unknown child membership and rejects invalid identities or duplicate child ids', () => {
    const known = new Set([...KNOWN, 'subagent/catalog'])
    const data = { version: 1, childId: 'unreadable', childCreatedAt: 2, mode: 'unknown' }
    const event = { type: 'subagent/catalog', seq: 0, time: 1, data }
    const valid = artifact([event])
    expect(restoreReleasedV5Artifact(valid, known)).toBe(valid)
    expect(() => restoreReleasedV5Artifact(artifact([{ ...event, data: { ...data, label: 'retained' } }]), known)).not.toThrow()
    for (const invalid of [null, { ...data, version: 0 }, { ...data, version: 2 }, { ...data, version: 4 },
      { ...data, childId: 1 }, { ...data, childCreatedAt: -1 }, { ...data, mode: 'invalid' }, { ...data, label: null }]) {
      expect(() => restoreReleasedV5Artifact(artifact([{ ...event, data: invalid }]), known)).toThrow()
    }
    for (const released of [
      { version: 0, mode: 'one-shot' },
      { version: 0, mode: 'continuable', label: 'named' },
      { version: 1, mode: 'one-shot' },
      { version: 1, mode: 'continuable', label: 'named' },
      { version: 2, mode: 'external' },
      { version: 3, mode: 'external', name: 'child' },
      { version: 3, mode: 'continuable', label: 'named', name: 'child' },
    ]) {
      expect(restoreReleasedV5Artifact(artifact([{ ...event, data: { ...data, ...released } }]), known)).toBeDefined()
    }
    expect(() => restoreReleasedV5Artifact(artifact([event, { ...event, seq: 1 }]), known)).toThrow('duplicate catalog child')
    expect(() => restoreReleasedV5Artifact(artifact([event, { type: 'subagent/catalog', seq: 1, time: 1,
      data: { ...data, mode: 'one-shot' } }]), known)).toThrow('duplicate catalog child')
  })

  it('validates only the envelope in physical mode', () => {
    const unknown = conversation()
    unknown.splice(2, 0, { type: 'campaign/unknown', seq: 0, time: 1, data: { x: 1 } })
    for (const [index, item] of unknown.entries()) (item as { seq: number }).seq = index
    expect(() => { assertReleasedV5PhysicalArtifact(artifact(unknown)) }).not.toThrow()
    expect(() => restoreReleasedV5Artifact(artifact(unknown), KNOWN))
      .toThrow(/unknown event type/)
  })

  it('refuses unknown non-ignorable types and admits ignorable ones', () => {
    const unknown = conversation()
    unknown.splice(2, 0, { type: 'campaign/unknown', seq: 99, time: 1, data: { x: 1 } })
    expect(() => restoreReleasedV5Artifact(artifact(unknown), KNOWN))
      .toThrow(/unknown event type/)
    const ignorable = conversation()
    ignorable.splice(0, 0, {
      type: 'campaign/unknown', seq: 0, time: 1, ignorable: true, data: { x: 1 },
    })
    for (const [index, item] of ignorable.entries()) (item as { seq: number }).seq = index
    expect(() => restoreReleasedV5Artifact(artifact(ignorable), new Set([...KNOWN, 'campaign/unknown'])))
      .not.toThrow()
  })

  it('enforces V5-owned event density', () => {
    expect(() => restoreReleasedV5Artifact(artifact([
      { type: 'turn/start', time: 1, data: {} },
    ]), KNOWN)).toThrow(/is not dense/)
    expect(() => restoreReleasedV5Artifact(artifact([
      conversation()[0]!, { ...conversation()[1]!, seq: 3 },
    ]), KNOWN)).toThrow(/is not dense/)
  })

  it('enforces end-seed marker agreement', () => {
    const marker = (seq: number, inherited: boolean) => ({
      type: 'session/end-seed', seq, time: 1, data: { ...(inherited ? { inherited: true } : {}) },
    })
    expect(() => restoreReleasedV5Artifact(
      artifact([marker(0, true)], header({ isSeeded: true }), 0),
      new Set([...KNOWN, 'session/end-seed']),
    )).not.toThrow()
    expect(() => restoreReleasedV5Artifact(
      artifact([marker(0, false), marker(1, true)], header({ isSeeded: true }), 0),
      new Set([...KNOWN, 'session/end-seed']),
    )).toThrow(/seeded header disagrees/)
    expect(() => restoreReleasedV5Artifact(
      artifact([marker(0, true)], header(), 0),
      new Set([...KNOWN, 'session/end-seed']),
    )).toThrow(/unseeded Session contains an inherited end-seed marker/)
  })

  it('refuses non-object records and non-string event types', () => {
    expect(() => restoreReleasedV5Artifact(artifact([{ type: 3, seq: 0, time: 1, data: {} }]), KNOWN))
      .toThrow(/unknown event type/)
    expect(() => restoreReleasedV5Artifact(artifact([null as never]), KNOWN))
      .toThrow()
  })
})
