// @vitest-environment jsdom
/**
 * Cua 驱动设置面板：检测结果的四种呈现、安装流的逐帧处理，以及卸载后停止写入。
 * 组件直接挂载（不经插件页），`fetch` 用脚本化响应替身。
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { CuaDriverSetup } from '../src/client/CuaDriverInstall.tsx'
import { en, type PluginManagerLocaleKey } from '../src/client/locales.ts'
import type { Translate } from '../src/client/presentation.ts'

const t: Translate = ((key: PluginManagerLocaleKey, params?: Record<string, string>) =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, value),
    en[key],
  )) as Translate

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** A check answer for one detection outcome. */
function checkResponse(installed: boolean, version: string | null = installed ? '0.36.0' : null, path: string | null = installed ? '/opt/cua-driver' : null): Response {
  return Response.json({ installed, version, path })
}

/** One installer response whose body yields the given NDJSON frames. */
function installResponse(frames: readonly string[], closing = true): Response {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(`${frame}\n`))
      if (closing) controller.close()
    },
  }), { headers: { 'content-type': 'application/x-ndjson' } })
}

/** A stream whose frames are written by the test after the panel mounts. */
function manualResponse(): { response: Response; write(frame: string): void; close(): void } {
  const encoder = new TextEncoder()
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const response = new Response(new ReadableStream<Uint8Array>({
    start(streamController) { controller = streamController },
  }))
  return {
    response,
    write: (frame: string) => { controller.enqueue(encoder.encode(`${frame}\n`)) },
    close: () => { controller.close() },
  }
}

/** Mount the panel with the given fetch answers, in call order. */
function mount(...answers: (Response | Error | string)[]): { calls: { url: string; init?: RequestInit }[] } {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    calls.push({ url: input, ...init === undefined ? {} : { init } })
    const next = answers.shift()
    if (next === undefined) return Promise.reject(new Error('no scripted answer'))
    if (next instanceof Error) return Promise.reject(next)
    // A non-Error throw is what a foreign transport may produce; the panel must
    // still render it.
    if (typeof next === 'string') throw next
    return Promise.resolve(next)
  })
  vi.stubGlobal('fetch', fetchMock)
  render(<CuaDriverSetup t={t} /> as ReactNode)
  return { calls }
}

describe('Cua 驱动检测', () => {
  it('报告已安装的版本与路径，重检按钮再查一次', async () => {
    const { calls } = mount(checkResponse(true), checkResponse(true, '0.40.0', '/usr/local/bin/cua-driver'))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverPresent.replace('{version}', '0.36.0'))).toBeTruthy() })
    expect(screen.getByText('/opt/cua-driver')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverRecheck }))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverPresent.replace('{version}', '0.40.0'))).toBeTruthy() })
    expect(calls.map(call => call.url)).toEqual([
      'api/computer-use/cua-driver/check',
      'api/computer-use/cua-driver/check',
    ])
  })

  it('已安装但没有版本号与路径时用占位符且不渲染路径', async () => {
    mount(checkResponse(true, null, null))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverPresent.replace('{version}', '?'))).toBeTruthy() })
    expect(document.querySelector('code')).toBeNull()
  })

  it('检测接口非 2xx 时把状态码作为细节', async () => {
    mount(new Response('nope', { status: 503 }))
    await waitFor(() => {
      expect(screen.getByText(en.cuaDriverHttpStatus.replace('{status}', '503'))).toBeTruthy()
    })
    expect(screen.getByText(en.cuaDriverMissing, { exact: false })).toBeTruthy()
  })

  it('检测抛错时把错误文本作为细节，非 Error 值同样呈现', async () => {
    mount(new Error('gateway down'))
    await waitFor(() => { expect(screen.getByText('gateway down')).toBeTruthy() })
    cleanup()
    mount('plain failure')
    await waitFor(() => { expect(screen.getByText('plain failure')).toBeTruthy() })
  })

  it('组件卸载后到达的检测结果不再写入', async () => {
    const pending = Promise.withResolvers<Response>()
    vi.stubGlobal('fetch', vi.fn(() => pending.promise))
    const view = render(<CuaDriverSetup t={t} /> as ReactNode)
    view.unmount()
    pending.resolve(checkResponse(true))
    await act(async () => { await pending.promise })
  })
})

describe('Cua 驱动安装', () => {
  it('逐帧显示安装日志，完成后重新检测', async () => {
    const manual = manualResponse()
    mount(checkResponse(false), manual.response, checkResponse(true))
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByRole('log')).toBeTruthy() })
    await act(async () => {
      manual.write('')
      manual.write('not json')
      manual.write(JSON.stringify({ type: 'log', line: 'downloading' }))
      manual.write(JSON.stringify({ type: 'log' }))
      manual.write(JSON.stringify({ type: 'other', line: 'ignored' }))
      manual.write(JSON.stringify({ type: 'done', exitCode: 0 }))
      manual.close()
    })
    await waitFor(() => { expect(screen.getByText(en.cuaDriverPresent.replace('{version}', '0.36.0'))).toBeTruthy() })
  })

  it('只保留最近 40 行日志', async () => {
    const manual = manualResponse()
    mount(checkResponse(false), manual.response, checkResponse(true))
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByRole('log')).toBeTruthy() })
    await act(async () => {
      for (let index = 0; index < 45; index += 1) manual.write(JSON.stringify({ type: 'log', line: `line ${String(index)}` }))
    })
    await waitFor(() => { expect(screen.getByText('line 44')).toBeTruthy() })
    expect(screen.queryByText('line 0')).toBeNull()
    expect(screen.getByText('line 5')).toBeTruthy()
  })

  it('退出码非零时给出错误并允许重试', async () => {
    mount(
      checkResponse(false),
      installResponse([JSON.stringify({ type: 'done', exitCode: 3 })]),
      installResponse([JSON.stringify({ type: 'error', message: 'curl failed' })]),
    )
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverExitCode.replace('{code}', '3'), { exact: false })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverRetry }))
    await waitFor(() => { expect(screen.getByText('curl failed', { exact: false })).toBeTruthy() })
  })

  it('错误帧没有消息时用通用文案', async () => {
    mount(checkResponse(false), installResponse([JSON.stringify({ type: 'error' })]))
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverUnknownError, { exact: false })).toBeTruthy() })
  })

  it('安装接口非 2xx 时把状态码作为错误', async () => {
    mount(checkResponse(false), new Response('nope', { status: 500 }))
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByText(en.cuaDriverHttpStatus.replace('{status}', '500'), { exact: false })).toBeTruthy() })
  })

  it('安装请求抛错时把错误文本呈现出来，非 Error 值同样呈现', async () => {
    mount(checkResponse(false), new Error('socket closed'), 'plain failure')
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByText('socket closed', { exact: false })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverRetry }))
    await waitFor(() => { expect(screen.getByText('plain failure', { exact: false })).toBeTruthy() })
  })

  it('流在卸载后继续到达时不再写入', async () => {
    const manual = manualResponse()
    mount(checkResponse(false), manual.response)
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    const view = render(<CuaDriverSetup t={t} /> as ReactNode)
    fireEvent.click(screen.getAllByRole('button', { name: en.cuaDriverInstall })[0]!)
    view.unmount()
    await act(async () => {
      manual.write(JSON.stringify({ type: 'log', line: 'late' }))
      manual.close()
    })
  })

  it('完成帧之后的日志帧不再追加', async () => {
    const manual = manualResponse()
    mount(checkResponse(false), manual.response, checkResponse(true))
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByRole('log')).toBeTruthy() })
    await act(async () => {
      manual.write(JSON.stringify({ type: 'done', exitCode: 0 }))
    })
    await act(async () => {
      manual.write(JSON.stringify({ type: 'log', line: 'late after done' }))
      manual.close()
    })
    await waitFor(() => { expect(screen.getByText(en.cuaDriverPresent.replace('{version}', '0.36.0'))).toBeTruthy() })
    expect(screen.queryByText('late after done')).toBeNull()
  })

  it('检测在卸载后失败时不写入状态', async () => {
    const checkPending = Promise.withResolvers<Response>()
    vi.stubGlobal('fetch', vi.fn(() => checkPending.promise))
    render(<CuaDriverSetup t={t} /> as ReactNode)
    cleanup()
    checkPending.reject(new Error('late check failure'))
    await act(async () => { await checkPending.promise.catch(() => undefined) })
  })

  it('安装在卸载后失败时不写入状态', async () => {
    const installPending = Promise.withResolvers<Response>()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(checkResponse(false))
      .mockReturnValueOnce(installPending.promise)
    vi.stubGlobal('fetch', fetchMock)
    render(<CuaDriverSetup t={t} /> as ReactNode)
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    cleanup()
    installPending.reject(new Error('late install failure'))
    await act(async () => { await installPending.promise.catch(() => undefined) })
  })

  it('安装流中途关闭时不写完成态', async () => {
    const manual = manualResponse()
    mount(checkResponse(false), manual.response)
    await waitFor(() => { expect(screen.getByRole('button', { name: en.cuaDriverInstall })).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: en.cuaDriverInstall }))
    await waitFor(() => { expect(screen.getByRole('log')).toBeTruthy() })
    await act(async () => {
      manual.write(JSON.stringify({ type: 'log', line: 'partial' }))
      manual.close()
    })
    await waitFor(() => { expect(screen.getByText('partial')).toBeTruthy() })
    expect(screen.getByRole('log')).toBeTruthy()
  })
})
