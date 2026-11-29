// @vitest-environment jsdom
/**
 * a2a 状态指示器的浏览器入口：字典注册、`a2aStatus` store 的提供与释放，
 * 以及设置页 section 的发布与注入面。
 */
import { describe, expect, it, vi } from 'vitest'
import { apply, NS } from '../src/client/index.ts'
import { A2aStatusSection } from '../src/client/A2aStatusSection.tsx'
import { A2aStatusStore } from '../src/client/a2a-status-store.ts'
import { zh } from '../src/client/locales.ts'
import type { A2AStatus } from '@reachforstar/dsh-a2a-status/types'

const STATUS: A2AStatus = {
  hostRunning: true,
  hostPort: 9310,
  kafkaPhase: 'ready',
  kafkaReady: true,
  kafkaBrokers: ['127.0.0.1:9092'],
  kafkaFailure: null,
  kafkaDiagnostic: '',
}

interface SectionSpec {
  name: string
  id: string
  order: number
  label: () => string
  locale: string
  inject: () => { controller: A2aStatusStore; hooks: { snapshot: unknown } }
}

/** 最小内存上下文：记录 effect、字典、provide 与 section 注册。 */
function bench(status: () => Promise<{ ok: true; value: A2AStatus } | { ok: false; error: { code: string; message: string } }>) {
  const effects: { run: () => void; dispose?: () => void; label?: string }[] = []
  const provided = new Map<string, unknown>()
  let published: SectionSpec | undefined
  const ctx = {
    effect(callback: () => (() => void) | undefined, label?: string) {
      const entry: { run: () => void; dispose?: () => void; label?: string } = {
        run: () => {
          const dispose = callback()
          if (dispose !== undefined) entry.dispose = dispose
        },
        ...label === undefined ? {} : { label },
      }
      effects.push(entry)
    },
    locale: {
      register: vi.fn(),
      bind: vi.fn(() => (key: string) => key),
    },
    provide(name: string, value: unknown) {
      provided.set(name, value)
      return () => { provided.delete(name) }
    },
    remote: { a2a: { status } },
    slots: {
      inject: vi.fn((_name: string, setup: () => unknown) => { setup() }),
      register: vi.fn((spec: SectionSpec, component: unknown) => {
        expect(component).toBe(A2aStatusSection)
        published = spec
        return () => {}
      }),
    },
  }
  return { ctx, effects, provided, published: () => published }
}

describe('ui-a2a-status 浏览器入口', () => {
  it('注册字典、提供 store 并把 section 挂到设置页', () => {
    const b = bench(async () => ({ ok: true, value: STATUS }))
    apply(b.ctx as never)
    for (const effect of b.effects) effect.run()

    expect(b.ctx.locale.register).toHaveBeenCalledWith(NS, expect.objectContaining({ zh: zh }))
    expect(b.ctx.slots.inject).toHaveBeenCalledWith('settings.section', expect.any(Function))
    const spec = b.published()
    expect(spec).toMatchObject({ name: 'settings.section', id: 'a2a-status', order: 35, locale: NS })
    expect(spec?.label()).toBe('nav')
    expect(b.provided.get('a2aStatus')).toBeInstanceOf(A2aStatusStore)
    expect(spec?.inject().controller).toBe(b.provided.get('a2aStatus'))
  })

  it('Remote 成功时把值交给 store', async () => {
    const b = bench(async () => ({ ok: true, value: STATUS }))
    apply(b.ctx as never)
    for (const effect of b.effects) effect.run()
    const store = b.provided.get('a2aStatus') as A2aStatusStore
    await store.load()
    expect(store.store.getSnapshot()).toMatchObject({ status: 'ready', available: true, hostPort: 9310 })
  })

  it('Remote 失败时把错误码与消息拼进异常', async () => {
    const b = bench(async () => ({ ok: false, error: { code: 'A2A_UNAVAILABLE', message: 'host down' } }))
    apply(b.ctx as never)
    for (const effect of b.effects) effect.run()
    const store = b.provided.get('a2aStatus') as A2aStatusStore
    await store.load()
    expect(store.store.getSnapshot()).toMatchObject({
      status: 'error',
      error: 'a2a.status failed: A2A_UNAVAILABLE: host down',
    })
  })

  it('释放 effect 时撤销 provide 并释放 store', async () => {
    const b = bench(async () => ({ ok: true, value: STATUS }))
    apply(b.ctx as never)
    for (const effect of b.effects) effect.run()
    const store = b.provided.get('a2aStatus') as A2aStatusStore
    const dispose = vi.spyOn(store, 'dispose')
    const provideEffect = b.effects.find(effect => effect.label === 'ui-a2a-status: provide a2aStatus store')
    provideEffect?.dispose?.()
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(b.provided.has('a2aStatus')).toBe(false)
  })
})
