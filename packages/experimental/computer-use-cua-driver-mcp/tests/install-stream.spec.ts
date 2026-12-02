/**
 * 安装流的帧协议：`runInstall` 把官方安装子进程的输出转成逐行 NDJSON。
 * 子进程在这里被替换成脚本化的替身，因为真实安装会下载并执行上游脚本。
 */
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { installStream, runInstall } from '../src/installer.ts'

interface FakeChild extends EventEmitter {
  readonly stdout: Readable
  readonly stderr: Readable
  readonly kill: ReturnType<typeof vi.fn>
}

const spawns = vi.hoisted(() => ({
  calls: [] as unknown[][],
  next: undefined as FakeChild | undefined,
  failNext: false,
  failWith: undefined as string | undefined,
}))

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>()
  return {
    ...actual,
    spawn: vi.fn((...args: unknown[]) => {
      spawns.calls.push(args)
      if (spawns.failNext) {
        spawns.failNext = false
        throw spawns.failWith ?? new Error('spawn blocked')
      }
      return spawns.next
    }),
  }
})

/** One scripted child: its stdout/stderr are read from the fixture's writes. */
function fakeChild(): { child: FakeChild; stdout: Readable; stderr: Readable } {
  const child = new EventEmitter() as FakeChild
  const stdout = new Readable({ read() {} })
  const stderr = new Readable({ read() {} })
  Object.assign(child, { stdout, stderr, kill: vi.fn() })
  spawns.next = child
  return { child, stdout, stderr }
}

/** Let buffered stream data reach its listeners before the next scripted event. */
function tick(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 10))
}

/** Drain a stream into its JSON frames. */
async function frames(stream: ReadableStream<Uint8Array>): Promise<Record<string, unknown>[]> {
  const text = await new Response(stream).text()
  return text.split('\n').filter(line => line.length > 0).map(line => JSON.parse(line) as Record<string, unknown>)
}

describe('runInstall 帧协议', () => {
  it('按行转发 stdout 与 stderr，退出时补上尾行并给出退出码', async () => {
    const { child, stdout, stderr } = fakeChild()
    const pending = frames(runInstall())
    expect(spawns.calls[0]).toEqual(['bash', ['-c', expect.stringContaining('install.sh') as string], { stdio: ['ignore', 'pipe', 'pipe'] }])
    stdout.push('line one\nline two\r')
    await tick()
    stderr.push('warned\n')
    await tick()
    stdout.push('trailing without newline')
    // 让已缓冲的数据先流到监听器，再模拟退出（退出会关闭控制器）。
    await tick()
    child.emit('exit', 0)
    const lines = await pending
    expect(lines).toEqual([
      { type: 'log', line: expect.stringContaining('Downloading and running') as string },
      { type: 'log', line: 'line one' },
      { type: 'log', line: 'line two' },
      { type: 'log', line: '[stderr] warned' },
      { type: 'log', line: 'trailing without newline' },
      { type: 'done', exitCode: 0 },
    ])
  })

  it('子进程没有退出码时以 -1 收尾，空行不产生帧', async () => {
    const { child, stdout } = fakeChild()
    const pending = frames(runInstall())
    stdout.push('\n\n')
    await new Promise(resolve => setTimeout(resolve, 10))
    child.emit('exit', null)
    expect(await pending).toEqual([
      { type: 'log', line: expect.stringContaining('Downloading and running') as string },
      { type: 'done', exitCode: -1 },
    ])
  })

  it('子进程启动失败时给出错误帧', async () => {
    const { child } = fakeChild()
    const pending = frames(runInstall())
    child.emit('error', new Error('spawn bash ENOENT'))
    expect(await pending).toEqual([
      { type: 'log', line: expect.stringContaining('Downloading and running') as string },
      { type: 'error', message: 'spawn bash ENOENT' },
    ])
  })

  it('spawn 同步抛出时给出错误帧', async () => {
    spawns.next = undefined
    spawns.failNext = true
    const pending = frames(runInstall())
    // 起不来就还没有任何进度行，流里只有错误帧。
    expect(await pending).toEqual([{ type: 'error', message: 'spawn blocked' }])
  })

  it('退出时补上两路各自的尾行，stderr 尾行同样带前缀', async () => {
    const { child, stdout, stderr } = fakeChild()
    const pending = frames(runInstall())
    stdout.push('out-tail')
    stderr.push('err-tail')
    await tick()
    child.emit('exit', 0)
    expect(await pending).toEqual([
      { type: 'log', line: expect.stringContaining('Downloading and running') as string },
      { type: 'log', line: 'out-tail' },
      { type: 'log', line: '[stderr] err-tail' },
      { type: 'done', exitCode: 0 },
    ])
  })

  it('spawn 抛出非 Error 值时同样给出错误帧', async () => {
    spawns.next = undefined
    spawns.failNext = true
    spawns.failWith = 'blocked by policy'
    try {
      expect(await frames(runInstall())).toEqual([{ type: 'error', message: 'blocked by policy' }])
    } finally {
      spawns.failWith = undefined
    }
  })

  it('installStream 产出同一份协议流', async () => {
    const { child } = fakeChild()
    const pending = frames(installStream())
    child.emit('exit', 0)
    expect((await pending).at(-1)).toEqual({ type: 'done', exitCode: 0 })
  })
})
