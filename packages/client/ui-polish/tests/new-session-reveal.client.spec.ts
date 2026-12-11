/** watchNewSessionReveal: a New-session click opens the workbench and keeps it
 * through the asynchronous Conversation reveal, without fighting later panels. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { watchNewSessionReveal } from '../src/client/new-session-reveal.ts'

/** A mutable main-panel selection source. */
function panel(initial: string | null) {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    source: {
      getSnapshot: () => ({ activePanelId: current }),
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
    },
    publish(next: string | null): void {
      current = next
      for (const fn of listeners) fn()
    },
  }
}

afterEach(() => { vi.useRealTimers() })

describe('watchNewSessionReveal', () => {
  it('selects the workbench on the click', () => {
    const panels = panel(null)
    const select = vi.fn()
    const reveal = watchNewSessionReveal(panels.source, select)
    reveal.notify()
    expect(select).toHaveBeenCalledOnce()
    reveal.dispose()
  })

  it('re-selects after the asynchronous Conversation reveal', () => {
    const panels = panel('paperWorkbench')
    const select = vi.fn()
    const reveal = watchNewSessionReveal(panels.source, select)
    reveal.notify()
    expect(select).toHaveBeenCalledOnce()
    // The Session navigation reveals the Conversation after creating the Session.
    panels.publish(null)
    expect(select).toHaveBeenCalledTimes(2)
    // The arm is spent; a later Conversation reveal does not steal the panel.
    panels.publish(null)
    expect(select).toHaveBeenCalledTimes(2)
    reveal.dispose()
  })

  it('ignores non-Conversation panel changes while armed', () => {
    const panels = panel(null)
    const select = vi.fn()
    const reveal = watchNewSessionReveal(panels.source, select)
    reveal.notify()
    panels.publish('plugins')
    expect(select).toHaveBeenCalledOnce()
    panels.publish(null)
    expect(select).toHaveBeenCalledTimes(2)
    reveal.dispose()
  })

  it('drops an unfulfilled arm after the timeout', () => {
    vi.useFakeTimers()
    const panels = panel('paperWorkbench')
    const select = vi.fn()
    const reveal = watchNewSessionReveal(panels.source, select)
    reveal.notify()
    vi.advanceTimersByTime(10_000)
    panels.publish(null)
    expect(select).toHaveBeenCalledOnce()
    reveal.dispose()
  })

  it('stops observing after disposal', () => {
    const panels = panel('paperWorkbench')
    const select = vi.fn()
    const reveal = watchNewSessionReveal(panels.source, select)
    reveal.notify()
    reveal.dispose()
    panels.publish(null)
    expect(select).toHaveBeenCalledOnce()
  })
})
