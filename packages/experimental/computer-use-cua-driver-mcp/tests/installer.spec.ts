/** Driver discovery: PATH, the installers' own locations, and spaced Windows install paths. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, platform, arch, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkDriver, driverCandidates, platformDescriptor, resolveDriverExecutables } from '../src/installer.ts'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async root => rm(root, { recursive: true, force: true })))
})

describe('checkDriver', () => {
  it('reports an entirely absent driver as not installed', async () => {
    // An absolute path outside every install location is the only case where a
    // machine that already has the driver still reports absence.
    await expect(checkDriver('/nonexistent/cua-driver-that-does-not-exist')).resolves.toEqual({
      installed: false, version: null, path: null,
    })
  })

  it('probes the configured command first, then the installers’ own locations', async () => {
    const candidates = await resolveDriverExecutables('cua-driver')
    expect(candidates[0]).toBe('cua-driver')
    expect(candidates.slice(1)).toEqual(driverCandidates().filter(candidate => candidate !== undefined))
  })

  it('leaves an absolute configured path alone', async () => {
    await expect(resolveDriverExecutables('/opt/cua/cua-driver')).resolves.toEqual(['/opt/cua/cua-driver'])
  })

  it('names the install locations of this platform', () => {
    const candidates = driverCandidates()
    expect(candidates.length).toBeGreaterThan(0)
    expect(candidates.some(candidate => candidate.includes('.cua-driver'))).toBe(true)
  })

  it.skipIf(process.platform !== 'win32')('finds a driver whose install path contains spaces', async () => {
    // Windows resolves `.cmd` shims through a shell, and the shell splits the
    // command at its first space: `C:\Program Files\...` fails unless quoted.
    const root = await mkdtemp(join(tmpdir(), 'cua driver '))
    roots.push(root)
    const shim = join(root, 'cua-driver.cmd')
    await writeFile(shim, '@echo off\r\necho 1.2.3\r\n')

    await expect(checkDriver(shim)).resolves.toEqual({ installed: true, version: '1.2.3', path: shim })
  })

  it.skipIf(process.platform === 'win32')('reads the version from an executable without a PATH entry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cua-driver-'))
    roots.push(root)
    const executable = join(root, 'cua-driver')
    await writeFile(executable, '#!/bin/sh\necho "cua-driver 9.8.7"\n', { mode: 0o755 })
    await mkdir(join(root, 'empty'), { recursive: true })

    await expect(checkDriver(executable)).resolves.toEqual({ installed: true, version: '9.8.7', path: executable })
  })

  it('reports a runnable driver that answers without a version', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cua-driver-'))
    roots.push(root)
    const executable = join(root, 'cua-driver')
    await writeFile(executable, '#!/bin/sh\necho ready\n', { mode: 0o755 })
    await expect(checkDriver(executable)).resolves.toEqual({ installed: true, version: 'ready', path: executable })
  })

  it('falls back to "unknown" when the driver answers nothing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cua-driver-'))
    roots.push(root)
    const executable = join(root, 'cua-driver')
    await writeFile(executable, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    await expect(checkDriver(executable)).resolves.toEqual({ installed: true, version: 'unknown', path: executable })
  })

  it('kills a driver that never answers and reports it absent', async () => {
    vi.useFakeTimers()
    try {
      const root = await mkdtemp(join(tmpdir(), 'cua-driver-hang-'))
      roots.push(root)
      const executable = join(root, 'cua-driver')
      await writeFile(executable, '#!/bin/sh\nsleep 30\n', { mode: 0o755 })
      const pending = checkDriver(executable)
      await vi.advanceTimersByTimeAsync(5_000)
      await expect(pending).resolves.toEqual({ installed: false, version: null, path: null })
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores install locations that hold no executable', async () => {
    const home = await mkdtemp(join(tmpdir(), 'cua-home-'))
    roots.push(home)
    const previous = process.env['HOME']
    process.env['HOME'] = home
    try {
      await expect(resolveDriverExecutables('cua-driver')).resolves.toEqual(['cua-driver'])
    } finally {
      if (previous === undefined) delete process.env['HOME']
      else process.env['HOME'] = previous
    }
  })

  it('treats a nonzero exit as not installed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cua-driver-'))
    roots.push(root)
    const executable = join(root, 'cua-driver')
    await writeFile(executable, '#!/bin/sh\necho 1.0.0\nexit 2\n', { mode: 0o755 })
    await expect(checkDriver(executable)).resolves.toEqual({ installed: false, version: null, path: null })
  })
})

describe('driverCandidates on Windows', () => {
  it('adds the LocalAppData install only when the variable is set', () => {
    const descriptor = Object.getOwnPropertyDescriptor(process, 'platform')!
    const localAppData = process.env['LOCALAPPDATA']
    Object.defineProperty(process, 'platform', { ...descriptor, value: 'win32' })
    try {
      process.env['LOCALAPPDATA'] = 'C:\\Users\\me\\AppData\\Local'
      expect(driverCandidates()).toEqual([
        join('C:\\Users\\me\\AppData\\Local', 'Programs', 'Cua', 'cua-driver', 'bin', 'cua-driver.exe'),
        join(homedir(), '.cua-driver', 'packages', 'current', 'cua-driver.exe'),
      ])
      delete process.env['LOCALAPPDATA']
      expect(driverCandidates()).toEqual([join(homedir(), '.cua-driver', 'packages', 'current', 'cua-driver.exe')])
    } finally {
      if (localAppData === undefined) delete process.env['LOCALAPPDATA']
      else process.env['LOCALAPPDATA'] = localAppData
      Object.defineProperty(process, 'platform', descriptor)
    }
  })

  it('names the platform descriptor from the running host', () => {
    expect(platformDescriptor()).toBe(`${platform()}-${arch()}`)
  })
})
