/** The Cua Driver SDK loads its shared library beside its own manifest, which the archive cannot hold. */
import { lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { getFileMatchers } from 'app-builder-lib/out/fileMatcher.js'
import { expect, it, onTestFinished } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'

/** Files of one Cua Driver SDK package: the loader names the library relative to this manifest. */
const DRIVER_FILES = ['package.json', 'libcua_driver_sdk.so', 'cua_driver_node_runtime.node']

it('leaves the whole Cua Driver SDK package outside the application archive', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cua-driver-unpack-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const appDir = join(root, 'app')
  const packageDir = join(appDir, 'node_modules', '@trycua', 'cua-driver-linux-x64-gnu')
  await mkdir(packageDir, { recursive: true })
  for (const name of DRIVER_FILES) await writeFile(join(packageDir, name), name)

  const config = createElectronBuilderConfig({
    DSH_DESKTOP_APP_ID: 'com.example.cua-driver',
    DSH_DESKTOP_UNSIGNED: '1',
    DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://policy.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://login.example.com'] }),
  }, 'linux', 'x64')
  expect(config.asarUnpack).toContain('**/node_modules/@trycua/**/*')

  const matchers = getFileMatchers(
    { files: [], asarUnpack: [...config.asarUnpack] },
    'asarUnpack',
    join(root, 'resources', 'app'),
    { defaultSrc: appDir, globalOutDir: root, customBuildOptions: {}, macroExpander: (value: string) => value },
  )!
  const unpack = matchers[0]!.createFilter()
  for (const name of DRIVER_FILES) {
    const file = join(packageDir, name)
    // The manifest travels with the library: a package.json left inside app.asar makes dlopen
    // name an archive path the system loader cannot open.
    expect(unpack(file, await lstat(file)), name).toBe(true)
  }
  expect(dirname(join(packageDir, 'libcua_driver_sdk.so'))).toBe(packageDir)
})
