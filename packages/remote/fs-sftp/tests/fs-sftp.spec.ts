/**
 * SftpFileSystem over a REAL in-process ssh2 server (SFTP subsystem mapped
 * onto a temp directory, exec through the local shell). Remote paths are
 * POSIX absolute strings rooted at the server root (`/` maps to the temp
 * directory), so the suite is POSIX-shell-bound and skips on Windows.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { liveConfig } from '../../../settings/settings/tests/live-config.ts'
import LocalSshService from '@reachforstar/dsh-ssh-local'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import SandboxPolicyService from '@deepseek-ai/dsh-sandbox-policy'
import type { SandboxMode } from '@deepseek-ai/dsh-sandbox'
import { parsePatch } from '@deepseek-ai/dsh-fs-patch'
import { FsTargetKey } from '@deepseek-ai/dsh-fs'
import type { FsVersion } from '@deepseek-ai/dsh-fs'
import { SftpFileSystem } from '../src/index.ts'
import { TEST_SSH_PASSWORD, TEST_SSH_USERNAME, TestSshServer } from '../../ssh-local/tests/test-server.ts'

const posixSuite = process.platform === 'win32' ? describe.skip : describe

/**
 * One parsed update hunk over a single line, as a caller would pass it.
 * @param old - the line to replace.
 * @param replacement - the line to write instead.
 * @returns the operation's hunks.
 */
function hunks(old = 'old', replacement = 'new') {
  const [operation] = parsePatch(`*** Begin Patch\n*** Update File: a\n@@\n-${old}\n+${replacement}\n*** End Patch`)
  if (operation?.kind !== 'update') throw new Error('Expected update')
  return operation.hunks
}

/** One booted provider + its remote (test-server-root) file helpers. */
interface RemoteFs {
  fs: SftpFileSystem
  /** Local disk directory the SFTP root maps to, for out-of-band fixtures. */
  root: string
  /** Write one file under the SFTP root (the "remote disk"). */
  remoteWrite: (rel: string, content: string | Uint8Array) => Promise<void>
  remoteExists: (rel: string) => Promise<boolean>
  remoteRead: (rel: string) => Promise<string>
  dispose: () => Promise<void>
}

async function boot(mode: SandboxMode, workspaceRoot: string = '/ws'): Promise<RemoteFs> {
  const server = await TestSshServer.start()
  await mkdir(join(server.root, 'ws'), { recursive: true })
  await mkdir(join(server.root, 'tmp'), { recursive: true })
  const ctx = new Context()
  // Mount the provider as a real loader entry (its entry id owns the settings
  // section) and back `ctx.settings.update` with the live volatile config.
  const live = await liveConfig(ctx, LocalSshService, { defaultExecTimeoutMs: 60_000, maxExecTimeoutMs: 300_000, outputMaxBytes: 65_536 })
  ctx.provide('settings', {
    update: async (_entry: string, patch: Record<string, unknown>) => {
      await live.update(patch)
    },
  } as never)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SandboxPolicyService, { mode, workspaceRoot })
  const saved = await ctx.sshSftp.save({
    name: 'sftp-box',
    host: '127.0.0.1',
    port: server.port,
    username: TEST_SSH_USERNAME,
    auth: { kind: 'password', password: TEST_SSH_PASSWORD },
    connectTimeoutMs: 5000,
  })
  const fiber = await ctx.plugin(SftpFileSystem, { connection: saved.name, cwd: '/' })
  const fs = ctx.fs as SftpFileSystem
  return {
    fs,
    root: server.root,
    remoteWrite: async (rel, content) => {
      const path = join(server.root, ...rel.split('/'))
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, content)
    },
    remoteExists: async (rel) => {
      try {
        await stat(join(server.root, ...rel.split('/')))
        return true
      } catch {
        return false
      }
    },
    remoteRead: rel => readFile(join(server.root, ...rel.split('/')), 'utf8'),
    dispose: async () => {
      await fiber.dispose()
      await server.stop()
    },
  }
}

posixSuite('sftp filesystem provider', () => {
  let remote: RemoteFs

  beforeEach(async () => {
    remote = await boot('workspace-write')
  })

  afterEach(async () => {
    await remote.dispose()
  })

  it('resolves existing and missing paths to the remote identity', async () => {
    await remote.remoteWrite('ws/a.txt', 'hello')
    const existing = await remote.fs.resolve('ws/a.txt')
    expect(existing.displayPath).toBe('/ws/a.txt')
    expect(String(existing.targetKey)).toBe('/ws/a.txt')
    const missing = await remote.fs.resolve('ws/new/deep.txt')
    expect(String(missing.targetKey)).toBe('/ws/new/deep.txt')
  })

  it('resolves a path whose parent segment is a file as missing', async () => {
    await remote.remoteWrite('ws/blocker', 'not a directory')
    await expect(remote.fs.resolve('ws/blocker/child.txt')).rejects.toMatchObject({ code: 'FS_NOT_FOUND' })
  })

  it('stats files, directories, and missing paths', async () => {
    await remote.remoteWrite('ws/a.txt', '12345')
    const file = await remote.fs.stat(await remote.fs.resolve('ws/a.txt'))
    expect(file).toMatchObject({ type: 'file', size: 5 })
    expect(typeof file?.version).toBe('string')
    const dir = await remote.fs.stat(await remote.fs.resolve('ws'))
    expect(dir?.type).toBe('directory')
    expect(await remote.fs.stat(await remote.fs.resolve('ws/nope.txt'))).toBeUndefined()
  })

  it('reads text and rejects binary content', async () => {
    await remote.remoteWrite('ws/t.txt', 'line one\nline two')
    expect(await remote.fs.readText(await remote.fs.resolve('ws/t.txt'))).toBe('line one\nline two')
    await remote.remoteWrite('ws/b.bin', Buffer.from([0, 1, 2, 3]))
    await expect(remote.fs.readText(await remote.fs.resolve('ws/b.bin'))).rejects.toMatchObject({ code: 'FS_NOT_TEXT' })
  })

  it('reads bytes with a size limit and byte ranges', async () => {
    await remote.remoteWrite('ws/data.bin', Buffer.from('abcdefghij'))
    const target = await remote.fs.resolve('ws/data.bin')
    const full = Buffer.from(await remote.fs.readBytes(target, undefined, 1024))
    expect(full.toString('utf8')).toBe('abcdefghij')
    await expect(remote.fs.readBytes(target, undefined, 4)).rejects.toMatchObject({ code: 'FS_TOO_LARGE' })
    const range = Buffer.from(await remote.fs.readByteRange(target, { offset: 2, length: 3 }))
    expect(range.toString('utf8')).toBe('cde')
  })

  it('lists directory children in stable name order with metadata', async () => {
    await remote.remoteWrite('ws/b.txt', 'bb')
    await remote.remoteWrite('ws/a.txt', 'a')
    await remote.remoteWrite('ws/sub/x.txt', 'x')
    const entries = await remote.fs.listDir(await remote.fs.resolve('ws'))
    expect(entries.map(entry => entry.name)).toEqual(['a.txt', 'b.txt', 'sub'])
    const a = entries.find(entry => entry.name === 'a.txt')
    expect(a).toMatchObject({ type: 'file', size: 1 })
    expect(a?.target.targetKey).toBe(FsTargetKey('/ws/a.txt'))
    expect(entries.find(entry => entry.name === 'sub')?.type).toBe('directory')
    await expect(remote.fs.listDir(await remote.fs.resolve('ws/a.txt'))).rejects.toMatchObject({ code: 'FS_NOT_DIRECTORY' })
    await expect(remote.fs.listDir(await remote.fs.resolve('ws/nope'))).rejects.toMatchObject({ code: 'FS_NOT_FOUND' })
  })

  it('writes text with create/update outcomes and a diff basis', async () => {
    const create = await remote.fs.writeText(await remote.fs.resolve('ws/w.txt'), 'first', { createMode: 0o644 })
    expect(create.operation).toBe('create')
    expect(create.before).toBeNull()
    expect(create.after).toBe('first')
    expect(await remote.remoteRead('ws/w.txt')).toBe('first')
    const update = await remote.fs.writeText(await remote.fs.resolve('ws/w.txt'), 'second', { createMode: 0o644 })
    expect(update.operation).toBe('update')
    expect(update.before).toBe('first')
    expect(update.after).toBe('second')
  })

  it('enforces replaceIfVersion staleness', async () => {
    await remote.remoteWrite('ws/v.txt', 'v1')
    const target = await remote.fs.resolve('ws/v.txt')
    const version = (await remote.fs.stat(target))!.version
    await expect(remote.fs.writeText(target, 'v2', { createMode: 0o644, expected: { kind: 'replaceIfVersion', version: '0:0:0' as FsVersion } }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    // Re-read the version AFTER an out-of-band change; the guard must reject.
    await remote.remoteWrite('ws/v.txt', 'v1.5')
    await expect(remote.fs.writeText(target, 'v2', { createMode: 0o644, expected: { kind: 'replaceIfVersion', version } }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
  })

  it('enforces createIfAbsent against an existing file', async () => {
    await remote.remoteWrite('ws/c.txt', 'existing')
    await expect(remote.fs.writeText(await remote.fs.resolve('ws/c.txt'), 'new', { createMode: 0o644, expected: { kind: 'createIfAbsent' } }))
      .rejects.toMatchObject({ code: 'FS_NOT_OBSERVED' })
    const created = await remote.fs.writeText(await remote.fs.resolve('ws/c2.txt'), 'new', { createMode: 0o644, expected: { kind: 'createIfAbsent' } })
    expect(created.operation).toBe('create')
  })

  it('writes bytes through the SFTP temp-file + rename publish', async () => {
    const outcome = await remote.fs.writeBytes(await remote.fs.resolve('ws/bin.bin'), Uint8Array.from([1, 2, 3, 0, 254]), { createMode: 0o644 })
    expect(outcome.operation).toBe('create')
    const back = Buffer.from(await remote.fs.readBytes(await remote.fs.resolve('ws/bin.bin'), undefined, 1024))
    expect([...back]).toEqual([1, 2, 3, 0, 254])
  })

  it('edits literal text with a version guard and line-ending preservation', async () => {
    await remote.remoteWrite('ws/e.txt', 'alpha\r\nbeta\r\n')
    const target = await remote.fs.resolve('ws/e.txt')
    const version = (await remote.fs.stat(target))!.version
    await expect(remote.fs.editText(target, { oldString: 'alpha', newString: 'gamma', replaceAll: false }, { version: 'bogus' as FsVersion }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    const outcome = await remote.fs.editText(target, { oldString: 'alpha', newString: 'gamma', replaceAll: false }, { version })
    expect(outcome.before).toBe('alpha\nbeta\n')
    expect(outcome.after).toBe('gamma\nbeta\n')
    expect(await remote.remoteRead('ws/e.txt')).toBe('gamma\r\nbeta\r\n')
  })

  it('patches parsed hunks under a version guard and preserves ending style', async () => {
    await remote.remoteWrite('ws/p.txt', 'old\r\ntail\r\n')
    const target = await remote.fs.resolve('ws/p.txt')
    const version = (await remote.fs.stat(target))!.version
    await expect(remote.fs.patchText(target, hunks(), { version: 'bogus' as FsVersion }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    const outcome = await remote.fs.patchText(target, hunks(), { version })
    expect(outcome.before).toBe('old\ntail\n')
    expect(outcome.after).toBe('new\ntail\n')
    expect(await remote.remoteRead('ws/p.txt')).toBe('new\r\ntail\r\n')
  })

  it('reports an unmatched hunk, a missing source, and a binary source on patch', async () => {
    await remote.remoteWrite('ws/p2.txt', 'original\n')
    const target = await remote.fs.resolve('ws/p2.txt')
    await expect(remote.fs.patchText(target, hunks('old'))).rejects.toMatchObject({ code: 'FS_PATCH_MISMATCH' })
    expect(await remote.remoteRead('ws/p2.txt')).toBe('original\n')
    await expect(remote.fs.patchText(await remote.fs.resolve('ws/never.txt'), hunks()))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    await remote.remoteWrite('ws/bin.txt', new Uint8Array([1, 0, 2]))
    await expect(remote.fs.patchText(await remote.fs.resolve('ws/bin.txt'), hunks()))
      .rejects.toMatchObject({ code: 'FS_NOT_TEXT' })
  })

  it('deletes a guarded regular file and returns its bounded basis', async () => {
    await remote.remoteWrite('ws/d.txt', 'gone\n')
    const target = await remote.fs.resolve('ws/d.txt')
    const version = (await remote.fs.stat(target))!.version
    await expect(remote.fs.deleteFile(target, { version: 'bogus' as FsVersion })).rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    expect(await remote.fs.deleteFile(target, { version })).toEqual({ before: 'gone\n' })
    expect(await remote.remoteExists('ws/d.txt')).toBe(false)
    await expect(remote.fs.deleteFile(await remote.fs.resolve('ws/d.txt'))).rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    await mkdir(join(remote.root, 'ws', 'dir'), { recursive: true })
    await expect(remote.fs.deleteFile(await remote.fs.resolve('ws/dir'))).rejects.toMatchObject({ code: 'FS_NOT_REGULAR_FILE' })
  })

  it('moves a source onto a destination and reports both effects', { timeout: 15_000 }, async () => {
    await remote.remoteWrite('ws/src.txt', 'old\n')
    await remote.remoteWrite('ws/dest.txt', 'dest\n')
    const moved = await remote.fs.moveFile(await remote.fs.resolve('ws/src.txt'), await remote.fs.resolve('ws/dest.txt'), {})
    expect(moved).toMatchObject({
      sourceBefore: 'old\n',
      sourceDeleted: true,
      destination: { operation: 'update', before: 'dest\n', after: 'old\n' },
    })
    expect(await remote.remoteExists('ws/src.txt')).toBe(false)
    expect(await remote.remoteRead('ws/dest.txt')).toBe('old\n')
  })

  it('applies hunks while moving and creates the destination', { timeout: 15_000 }, async () => {
    await remote.remoteWrite('ws/src2.txt', 'old\n')
    const created = await remote.fs.moveFile(await remote.fs.resolve('ws/src2.txt'), await remote.fs.resolve('ws/new.txt'), { hunks: hunks() })
    expect(created).toMatchObject({ sourceDeleted: true, destination: { operation: 'create', before: null, after: 'new\n' } })
    expect(await remote.remoteRead('ws/new.txt')).toBe('new\n')
  })

  it('refuses an identical move target before touching either path', async () => {
    await remote.remoteWrite('ws/a.txt', 'a\n')
    const source = await remote.fs.resolve('ws/a.txt')
    await expect(remote.fs.moveFile(source, source, {})).rejects.toMatchObject({ code: 'FS_SAME_TARGET' })
  })

  it('reports a stale or directory move source', { timeout: 15_000 }, async () => {
    await remote.remoteWrite('ws/b.txt', 'b\n')
    await expect(remote.fs.moveFile(await remote.fs.resolve('ws/never.txt'), await remote.fs.resolve('ws/c.txt'), {}))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    await mkdir(join(remote.root, 'ws', 'dir-src'), { recursive: true })
    await expect(remote.fs.moveFile(await remote.fs.resolve('ws/dir-src'), await remote.fs.resolve('ws/c.txt'), {}))
      .rejects.toMatchObject({ code: 'FS_NOT_REGULAR_FILE' })
  })

  it('enforces the move destination guard', { timeout: 15_000 }, async () => {
    await remote.remoteWrite('ws/d-src.txt', 'old\n')
    await remote.remoteWrite('ws/d-dest.txt', 'dest\n')
    const source = await remote.fs.resolve('ws/d-src.txt')
    const destination = await remote.fs.resolve('ws/d-dest.txt')
    const version = (await remote.fs.stat(destination))!.version
    await expect(remote.fs.moveFile(source, destination, { expectedDestination: { kind: 'createIfAbsent' } }))
      .rejects.toMatchObject({ code: 'FS_NOT_OBSERVED' })
    await expect(remote.fs.moveFile(source, destination, { expectedDestination: { kind: 'replaceIfVersion', version: 'bogus' as FsVersion } }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    // A missing destination under a version guard reports the stale code, and a
    // directory destination is refused as a non-regular file.
    await expect(remote.fs.moveFile(source, await remote.fs.resolve('ws/gone.txt'), {
      expectedDestination: { kind: 'replaceIfVersion', version } }))
      .rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    await mkdir(join(remote.root, 'ws', 'dir-dest'), { recursive: true })
    await expect(remote.fs.moveFile(source, await remote.fs.resolve('ws/dir-dest'), {}))
      .rejects.toMatchObject({ code: 'FS_NOT_REGULAR_FILE' })
  })

  it('removes a file, an empty directory, and (only when asked) a directory tree', async () => {
    await remote.remoteWrite('ws/gone.txt', 'x')
    expect(await remote.fs.remove('ws/gone.txt')).toEqual({ kind: 'file' })
    expect(await remote.remoteExists('ws/gone.txt')).toBe(false)

    await mkdir(join(remote.root, 'ws', 'empty'), { recursive: true })
    expect(await remote.fs.remove('ws/empty')).toEqual({ kind: 'directory' })
    expect(await remote.remoteExists('ws/empty')).toBe(false)

    await remote.remoteWrite('ws/tree/deep/leaf.txt', 'leaf')
    await expect(remote.fs.remove('ws/tree')).rejects.toMatchObject({ code: 'FS_NOT_EMPTY' })
    expect(await remote.remoteRead('ws/tree/deep/leaf.txt')).toBe('leaf')
    expect(await remote.fs.remove('ws/tree', { recursive: true })).toEqual({ kind: 'directory' })
    expect(await remote.remoteExists('ws/tree')).toBe(false)
  })

  it('reports a missing entry as not found', async () => {
    await expect(remote.fs.remove('ws/never.txt')).rejects.toMatchObject({ code: 'FS_NOT_FOUND' })
  })

  it('fences removal by the writable roots', async () => {
    await remote.remoteWrite('else.txt', 'outside')
    await expect(remote.fs.remove('/else.txt')).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
    expect(await remote.remoteExists('else.txt')).toBe(true)

    await remote.remoteWrite('tmp/temp.txt', 't')
    expect(await remote.fs.remove('/tmp/temp.txt')).toEqual({ kind: 'file' })
    expect(await remote.remoteExists('tmp/temp.txt')).toBe(false)
  })

  it('denies writes outside the writable roots under workspace-write', async () => {
    await expect(remote.fs.writeText(await remote.fs.resolve('/else.txt'), 'x', { createMode: 0o644 })).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
    await expect(remote.fs.writeText(await remote.fs.resolve('/ws/..'), 'x', { createMode: 0o644 })).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
    expect(await remote.remoteExists('else.txt')).toBe(false)
    await expect(remote.fs.writeText(await remote.fs.resolve('/tmp/temp.txt'), 't', { createMode: 0o644 })).resolves.toMatchObject({ operation: 'create' })
    expect(await remote.remoteExists('tmp/temp.txt')).toBe(true)
  })

  it('denies every mutation under read-only but allows reads', async () => {
    const ro = await boot('read-only')
    try {
      await ro.remoteWrite('ws/r.txt', 'keep')
      expect(await ro.fs.readText(await ro.fs.resolve('ws/r.txt'))).toBe('keep')
      await expect(ro.fs.writeText(await ro.fs.resolve('ws/d.txt'), 'x', { createMode: 0o644 })).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
      await expect(ro.fs.writeBytes(await ro.fs.resolve('ws/d.bin'), Uint8Array.from([1]), { createMode: 0o644 })).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
      await expect(ro.fs.editText(await ro.fs.resolve('ws/r.txt'), { oldString: 'keep', newString: 'x', replaceAll: false }))
        .rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
    } finally {
      await ro.dispose()
    }
  })

  it('passes every mutation through under danger-full-access', async () => {
    const full = await boot('danger-full-access')
    try {
      await expect(full.fs.writeText(await full.fs.resolve('/else2.txt'), 'y', { createMode: 0o644 })).resolves.toMatchObject({ operation: 'create' })
    } finally {
      await full.dispose()
    }
  })

  it('reports the deployment default mode through the capability fact', async () => {
    expect(remote.fs.sandboxMode).toBe('workspace-write')
  })

  it('resolves through the shell probe when both worlds agree, and falls back when they diverge', async () => {
    // /proc exists on the real local fs the test server's exec runs in: seed
    // the SFTP world with the same path so the probe answer verifies.
    await remote.remoteWrite('proc/1/self', 'x')
    const agreed = await remote.fs.resolve('/proc')
    expect(String(agreed.targetKey)).toBe('/proc')
    // A real-fs path absent from the SFTP world: the probe answer must be
    // rejected and the lexical identity kept.
    const diverged = await remote.fs.resolve('/bin')
    expect(String(diverged.targetKey)).toBe('/bin')
    expect(await remote.fs.stat(diverged)).toBeUndefined()
  })

  it('rejects an empty path and a resolve abort', async () => {
    await expect(remote.fs.resolve('')).rejects.toMatchObject({ code: 'FS_NOT_FOUND' })
    const abort = new AbortController()
    abort.abort()
    await expect(remote.fs.resolve('ws/a.txt', { signal: abort.signal })).rejects.toMatchObject({ code: 'FS_ABORTED' })
  })

  it('resolves through the sandboxed write fence without a temp-file residue', async () => {
    await remote.fs.writeText(await remote.fs.resolve('ws/res.txt'), 'res', { createMode: 0o644 })
    const stray = (await remote.fs.listDir(await remote.fs.resolve('ws')))
      .filter(entry => entry.name.includes('.tmp'))
    expect(stray).toEqual([])
  })
})
