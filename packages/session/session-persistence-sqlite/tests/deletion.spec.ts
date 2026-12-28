/** Deletion capability refusal of the SQLite backend. @module */
import { Context } from '@deepseek-ai/cordis'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished } from 'vitest'
import { SessionId, SessionSeq, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import type { SessionPersistence } from '@deepseek-ai/dsh-session-persistence'
import * as plugin from '../src/index.ts'

const header = (id: string): SessionHeader => ({ version: SESSION_FORMAT_VERSION, id: SessionId(id), createdAt: 1, cwd: '/work', isSeeded: false })
const EVENTS: SessionEvent[] = [{ type: 'turn/start', seq: SessionSeq(0), time: 1, data: { turn: 1 } }]

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'dsh-sqlite-delete-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  async function mount(): Promise<SessionPersistence> {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    await ctx.plugin(plugin, { root, compression: 'none' })
    return ctx.sessionPersistence
  }
  async function stored(persistence: SessionPersistence, id: string): Promise<void> {
    const handle = await persistence.create(header(id))
    await handle.append(EVENTS)
    await handle.close()
  }
  return { mount, stored }
}

describe('SQLite session deletion', () => {
  it('reports deletion support and removes a reserved session', async () => {
    const { mount, stored } = await fixture()
    const persistence = await mount()
    await stored(persistence, 'kept')
    expect(persistence.capabilities()).toEqual({ delete: true })
    const reservation = await persistence.reserveDeletion(SessionId('kept'))
    await reservation.delete()
    await reservation.release()
    expect(await persistence.stat(SessionId('kept'))).toBeUndefined()
  })

  it('refuses a live writer and accepts an absent session', async () => {
    const { mount, stored } = await fixture()
    const persistence = await mount()
    await stored(persistence, 'kept')
    const writer = await persistence.create(header('live'))
    await expect(persistence.reserveDeletion(SessionId('live'))).rejects.toMatchObject({ name: 'SessionAlreadyOwnedError' })
    await writer.close()
    const absent = await persistence.reserveDeletion(SessionId('absolutely-missing'))
    await absent.delete()
    await absent.release()
    expect(await persistence.stat(SessionId('kept'))).toBeDefined()
  })
})
