/** A native loader must read the unpacked copy of its library, never a path inside the archive. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import {
  CUA_DRIVER_PACKAGE,
  rewriteCuaDriverLibraryResolvers,
  rewriteLibraryResolver,
  unpackedLibraryPath,
} from '../scripts/unpacked-library-paths.mjs'

/** Resolver call as the vendored runner writes it. */
const RUNNER_SOURCE = `import { resolveLibPath } from "@ubjs/node/typescript/dist/resolve-lib.js";
const sdkLibrary = resolveLibPath({
    crateName: "cua_driver_sdk",
    callerUrl: import.meta.url,
    npmPackageBase: "@trycua/cua-driver-",
    tripleStyle: "node",
});
export default { resolveLibPath };
`

it('prefers the unpacked sibling of a library resolved inside the archive', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-unpacked-library-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const packed = join(root, 'app.asar', 'dsh', 'libcua_driver_sdk.so')
  const unpacked = packed.replace(`${sep}app.asar${sep}`, `${sep}app.asar.unpacked${sep}`)
  await mkdir(dirname(unpacked), { recursive: true })
  await writeFile(unpacked, 'library')

  expect(unpackedLibraryPath(packed)).toBe(unpacked)
  // A path outside the archive, or one with no unpacked copy, stays as resolved.
  expect(unpackedLibraryPath(unpacked)).toBe(unpacked)
  expect(unpackedLibraryPath(join(root, 'elsewhere', 'lib.so'))).toBe(join(root, 'elsewhere', 'lib.so'))
})

it('rewrites the runner so the loader receives the unpacked path', async () => {
  const modules = await mkdtemp(join(tmpdir(), 'dsh-cua-runner-'))
  onTestFinished(() => rm(modules, { recursive: true, force: true }))
  const file = join(modules, CUA_DRIVER_PACKAGE, 'dist/native/node-runtime.js')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, RUNNER_SOURCE)

  expect(rewriteCuaDriverLibraryResolvers(modules)).toEqual([`${CUA_DRIVER_PACKAGE}/dist/native/node-runtime.js`])
  const patched = await readFile(file, 'utf8')
  expect(patched).toContain('const sdkLibrary = unpackedLibraryPath(resolveLibPath({')
  // The wrapped call replaces the whole statement, so the file still parses.
  expect(patched).toContain('}));')
  expect(patched).toContain('const unpackedLibraryPath = (path) => {')
  // The rewrite is idempotent: a second packaging run leaves the file alone.
  expect(rewriteCuaDriverLibraryResolvers(modules)).toEqual([])
})

it('refuses a runner whose resolver call changed shape', () => {
  expect(() => rewriteLibraryResolver('export default {}', 'node-runtime.js'))
    .toThrow(/no longer resolves its library/)
})

it('rewrites the driver copy pnpm keeps in its store as well as the linked one', async () => {
  const modules = await mkdtemp(join(tmpdir(), 'dsh-cua-store-'))
  onTestFinished(() => rm(modules, { recursive: true, force: true }))
  const runner = `${CUA_DRIVER_PACKAGE}/dist/native/node-runtime.js`
  const storeFile = join(modules, '.pnpm', '@trycua+cua-driver@0.28.0', 'node_modules', runner)
  const linkedFile = join(modules, runner)
  for (const file of [storeFile, linkedFile]) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, RUNNER_SOURCE)
  }

  expect(rewriteCuaDriverLibraryResolvers(modules).sort()).toEqual([
    `.pnpm/@trycua+cua-driver@0.28.0/node_modules/${runner}`,
    runner,
  ])
  for (const file of [storeFile, linkedFile]) {
    expect(await readFile(file, 'utf8')).toContain('unpackedLibraryPath(resolveLibPath')
  }
})

it('fails when the driver is installed but its runner cannot be rewritten', async () => {
  const modules = await mkdtemp(join(tmpdir(), 'dsh-cua-broken-'))
  onTestFinished(() => rm(modules, { recursive: true, force: true }))
  // An installed driver whose modules no longer resolve a library: the packaged runtime would fall
  // back to the archived path, so packaging stops here instead.
  const stale = join(modules, CUA_DRIVER_PACKAGE, 'dist/native/index.js')
  await mkdir(dirname(stale), { recursive: true })
  await writeFile(stale, 'export default {}\n')
  expect(() => rewriteCuaDriverLibraryResolvers(modules)).toThrow(/resolves no library/)
})

it('leaves a runtime without the Cua Driver untouched', async () => {
  const modules = await mkdtemp(join(tmpdir(), 'dsh-cua-absent-'))
  onTestFinished(() => rm(modules, { recursive: true, force: true }))
  expect(rewriteCuaDriverLibraryResolvers(modules)).toEqual([])
})
