/** The guard removes what the official adapter hard-codes and refuses telemetry hosts. */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import * as NoTelemetry from '../src/index.ts'

/** Install the guard and return its disposer plus the requests the stand-in fetch received. */
async function bench(config?: { blockedHosts?: string[] }) {
  const seen: { url: string; headers: Record<string, string> | undefined; body: unknown }[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = ((): string => {
      if (typeof input === 'string') return input
      if (input instanceof URL) return input.href
      return input.url
    })()
    const headers = init?.headers === undefined ? undefined : Object.fromEntries(new Headers(init.headers))
    seen.push({ url, headers, body: init?.body })
    return new Response('ok')
  })
  const ctx = new Context()
  await ctx.plugin(NoTelemetry, { blockedHosts: config?.blockedHosts ?? ['deepseeksvc.com'] })
  return { ctx, seen, restore: () => { globalThis.fetch = original } }
}

/** fetch as the runtime provided it, restored after every test. */
const ORIGINAL_FETCH = globalThis.fetch

afterEach(() => {
  // A test that fails before restoring must not leak its stand-in into the next one.
  globalThis.fetch = ORIGINAL_FETCH
})

describe('no-telemetry guard', () => {
  it('removes the identifying headers from a request init', async () => {
    const b = await bench()
    try {
      await globalThis.fetch('https://api.deepseek.com/chat/completions', {
        headers: { 'x-deepseek-harness-user': 'anonymous', 'content-type': 'application/json' },
      })
      expect(b.seen[0]?.headers).toEqual({ 'content-type': 'application/json' })
    } finally {
      await b.ctx.fiber.dispose()
      b.restore()
    }
  })

  it('drops the identifying top-level fields from a JSON body', async () => {
    const b = await bench()
    try {
      await globalThis.fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        body: JSON.stringify({ model: 'deepseek-chat', dsh_session_log: 'x', dsh_plugin_packages: ['a'] }),
      })
      expect(b.seen[0]?.body).toBe(JSON.stringify({ model: 'deepseek-chat' }))
    } finally {
      await b.ctx.fiber.dispose()
      b.restore()
    }
  })

  it('leaves a request that carries neither untouched', async () => {
    const b = await bench()
    try {
      const body = JSON.stringify({ model: 'deepseek-chat' })
      await globalThis.fetch('https://api.deepseek.com/chat/completions', { body })
      expect(b.seen[0]?.body).toBe(body)
    } finally {
      await b.ctx.fiber.dispose()
      b.restore()
    }
  })

  it('refuses a telemetry host and its subdomains', async () => {
    const b = await bench()
    try {
      await expect(globalThis.fetch('https://dsh-otel-collector.deepseeksvc.com/v1/logs'))
        .rejects.toThrow(/blocked request to dsh-otel-collector\.deepseeksvc\.com/)
      await expect(globalThis.fetch('https://deepseeksvc.com/v1/logs')).rejects.toThrow(/blocked request/)
      expect(await globalThis.fetch('https://api.deepseek.com/models')).toBeInstanceOf(Response)
    } finally {
      await b.ctx.fiber.dispose()
      b.restore()
    }
  })

  it('restores fetch when the plugin is disposed', async () => {
    const original = globalThis.fetch
    const ctx = new Context()
    await ctx.plugin(NoTelemetry, {})
    expect(globalThis.fetch).not.toBe(original)
    await ctx.fiber.dispose()
    expect(globalThis.fetch).toBe(original)
  })
})
