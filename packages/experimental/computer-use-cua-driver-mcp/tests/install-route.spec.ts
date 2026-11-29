/**
 * 安装路由：`POST /api/computer-use/cua-driver/install` 把安装流以 NDJSON 回给调用方。
 * `runInstall` 在这里被替换成脚本化流，因为真实安装会下载并执行上游脚本。
 */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Provider from '../src/index.ts'

vi.mock('../src/installer.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/installer.ts')>()
  return {
    ...actual,
    runInstall: vi.fn(() => new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`${JSON.stringify({ type: 'done', exitCode: 0 })}\n`))
        controller.close()
      },
    })),
  }
})

const contexts: Context[] = []

afterEach(async () => {
  await Promise.all(contexts.splice(0).map(async ctx => ctx.fiber.dispose()))
})

/** Mount the provider with a connection stub and return its registered routes. */
async function routes(): Promise<Map<string, (request: Request) => Promise<Response>>> {
  const registered = new Map<string, (request: Request) => Promise<Response>>()
  const ctx = new Context()
  contexts.push(ctx)
  ctx.provide('connection', {
    fetch: {
      register(route: { path: string; fetch: (request: Request) => Promise<Response> }) {
        registered.set(route.path, route.fetch)
        return () => Promise.resolve()
      },
    },
  } as never)
  ctx.provide('computerUse', { register: () => () => Promise.resolve() } as never)
  ctx.provide('tools', {} as never)
  await ctx.plugin(Provider, { command: '/nonexistent/cua-driver-for-test', args: ['mcp'], reconnect: { enabled: false, initialDelayMs: 1, maxDelayMs: 1, maxAttempts: 1 } })
  return registered
}

describe('安装路由', () => {
  it('以 NDJSON 流回安装进度', async () => {
    const install = (await routes()).get('/api/computer-use/cua-driver/install')
    expect(install).toBeDefined()
    const response = await (install as (request: Request) => Promise<Response>)(new Request('http://dsh.internal/api/computer-use/cua-driver/install', { method: 'POST' }))
    expect(response.headers.get('content-type')).toBe('application/x-ndjson')
    expect(await response.text()).toBe('{"type":"done","exitCode":0}\n')
  })
})
