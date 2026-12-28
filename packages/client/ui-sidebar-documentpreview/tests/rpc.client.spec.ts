/**
 * The address-to-read translation: a `dsh-resource://file/session/<id>/<path>`
 * address names the session the read runs under and the workspace-relative path
 * it hands the Host; absolute paths also travel inside the Session address.
 * An address without a Session fails loud.
 */
import { describe, expect, it, vi } from 'vitest'
import { sessionFileAddress } from '@deepseek-ai/dsh-util-workspace-path'
import { createReadPage, createWriteFile, createWriteFileBytes, hostFileOf } from '../src/client/rpc.ts'
import type { ReadWorkspaceFilePage, WorkspaceFilesReadRemote } from '../src/client/index.ts'
import { ADDRESS, FILE, PATH, SESSION, page } from './fixtures.client.ts'

describe('hostFileOf', () => {
  it('reads the session and the decoded relative path out of a session file address', () => {
    expect(hostFileOf(ADDRESS)).toEqual(FILE)
    expect(hostFileOf('dsh-resource://file/session/s%2F1/work/a%20b%23c.md')).toEqual({ sessionId: 's/1', path: 'work/a b#c.md' })
  })

  it.each(['/etc/hosts', 'C:/w/a b.md', '//host/share/a b.md'])('preserves the Session address\'s absolute path %s for the Host', (path) => {
    expect(hostFileOf(sessionFileAddress(SESSION, path))).toEqual({ sessionId: SESSION, path })
  })

  it('reads hostId out of a remote session file address', () => {
    expect(hostFileOf(sessionFileAddress(SESSION, '/srv/app/README.md', 'dev-01')))
      .toEqual({ sessionId: SESSION, hostId: 'dev-01', path: '/srv/app/README.md' })
  })

  it('throws for an address that is not a Session file address', () => {
    for (const address of [
      'dsh-resource://file/absolute/etc/hosts', 'dsh-resource://file/absolute/C:/w/a.md',
      'dsh-resource://file/shared/team/notes.md', 'dsh-resource://file/session', 'file:///work/notes.md', 'sidebar://guide',
    ]) {
      expect(() => hostFileOf(address)).toThrow('not a session file address')
    }
  })
})

describe('createReadPage', () => {
  it('binds the paged read to the Remote with SessionId, location, and offset as the only range', async () => {
    const read = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['read']>(() => Promise.resolve(page(4, ['d'], true)))
    const signal = new AbortController().signal
    const readPage: ReadWorkspaceFilePage = createReadPage({ workspaceFiles: { read, write: vi.fn(), writeBytes: vi.fn() } })
    await expect(readPage(SESSION, { path: PATH }, 4, signal)).resolves.toEqual(page(4, ['d'], true))
    expect(read).toHaveBeenCalledWith(SESSION, { path: PATH }, { offset: 4 }, signal)
    await expect(readPage(SESSION, { hostId: 'dev-01', path: PATH }, 4, signal)).resolves.toEqual(page(4, ['d'], true))
    expect(read).toHaveBeenLastCalledWith(SESSION, { hostId: 'dev-01', path: PATH }, { offset: 4 }, signal)
  })
})

describe('createWriteFile', () => {
  it('hands the Host the text and the version the editor read', async () => {
    const write = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['write']>(
      () => Promise.resolve({ ok: true, value: { absolutePath: '/host/work/notes.md', version: 'v2', bytes: 3 } }),
    )
    const signal = new AbortController().signal
    const save = createWriteFile({ workspaceFiles: { read: vi.fn(), write, writeBytes: vi.fn() } })

    await save(FILE, 'next', 'v1', signal)

    expect(write).toHaveBeenCalledWith(SESSION, { path: PATH }, 'next', { expectedVersion: 'v1' }, signal)
  })

  it('writes without a guard when the editor read no version', async () => {
    const write = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['write']>(
      () => Promise.resolve({ ok: true, value: { absolutePath: '/host/work/notes.md', version: 'v2', bytes: 3 } }),
    )
    const save = createWriteFile({ workspaceFiles: { read: vi.fn(), write, writeBytes: vi.fn() } })

    await save(FILE, 'fresh', undefined, new AbortController().signal)

    expect(write).toHaveBeenCalledWith(SESSION, { path: PATH }, 'fresh', {}, expect.anything())
  })
})

describe('createWriteFileBytes', () => {
  it('sends the bytes base64 encoded with the version the editor read', async () => {
    const writeBytes = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['writeBytes']>(
      () => Promise.resolve({ ok: true, value: { absolutePath: '/host/work/notes.docx', version: 'v2', bytes: 3 } }),
    )
    const signal = new AbortController().signal
    const save = createWriteFileBytes({ workspaceFiles: { read: vi.fn(), write: vi.fn(), writeBytes } })

    await save(FILE, Uint8Array.from([0, 255, 16]), 'v1', signal)

    expect(writeBytes).toHaveBeenCalledWith(SESSION, { path: PATH }, 'AP8Q', { expectedVersion: 'v1' }, signal)
  })

  it('writes without a guard when the editor read no version', async () => {
    const writeBytes = vi.fn<WorkspaceFilesReadRemote['workspaceFiles']['writeBytes']>(
      () => Promise.resolve({ ok: true, value: { absolutePath: '/host/work/notes.docx', version: 'v2', bytes: 0 } }),
    )
    const save = createWriteFileBytes({ workspaceFiles: { read: vi.fn(), write: vi.fn(), writeBytes } })

    await save(FILE, new Uint8Array(), undefined, new AbortController().signal)

    expect(writeBytes).toHaveBeenCalledWith(SESSION, { path: PATH }, '', {}, expect.anything())
  })
})
