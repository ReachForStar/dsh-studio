/**
 * Point a native library loader at the unpacked copy of its own package.
 *
 * A loader that names its library with an absolute path taken from `require.resolve` receives the
 * `app.asar` path, and the system dynamic loader cannot open a file inside the archive. The files
 * themselves are unpacked beside it, so the loader only has to read from `app.asar.unpacked`.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** The Cua Driver runner that resolves the SDK library from its platform package. */
export const CUA_DRIVER_RUNNER = '@trycua/cua-driver/dist/native/node-runtime.js'

/** Marker separating the archive path from the directory holding its unpacked files. */
const PACKED = `${sep}app.asar${sep}`
const UNPACKED = `${sep}app.asar.unpacked${sep}`

/** The resolver call whose result becomes the library path. */
const RESOLVED = /const sdkLibrary = (resolveLibPath\(\{[\s\S]*?\}\);)/u

/** Definition the rewritten module needs, injected ahead of its own imports. */
const PRELUDE = `import { existsSync as __existsSync } from "node:fs";
import { sep as __sep, join as __join } from "node:path";
const unpackedLibraryPath = (path) => {
  const packed = \`\${__sep}app.asar\${__sep}\`;
  if (!path.includes(packed)) return path;
  const candidate = path.replace(packed, \`\${__sep}app.asar.unpacked\${__sep}\`);
  return __existsSync(candidate) ? candidate : path;
};

`

/**
 * Rewrite a resolved library path to its unpacked sibling.
 *
 * @param path - Absolute path a loader resolved inside the application archive.
 * @returns The unpacked path when it exists, otherwise the input unchanged.
 */
export function unpackedLibraryPath(path) {
  if (!path.includes(PACKED)) return path
  const candidate = path.replace(PACKED, UNPACKED)
  return existsSync(candidate) ? candidate : path
}

/**
 * Rewrite one runner's resolver call so its result passes through {@link unpackedLibraryPath}.
 *
 * @param source - Contents of the runner.
 * @param relativePath - The runner's path, named when the expected shape is absent.
 * @returns The rewritten source.
 * @throws when the resolver call is absent, because the package changed shape and the library
 *   would otherwise be loaded from inside the archive again.
 */
export function rewriteLibraryResolver(source, relativePath) {
  if (!RESOLVED.test(source)) {
    throw new Error(`desktop package: ${relativePath} no longer resolves its library the expected way`)
  }
  return source.replace(RESOLVED, (_match, call) => `const sdkLibrary = unpackedLibraryPath(${call})`)
}

/** Directory names pnpm keeps under the tree's store, empty when the tree has no store. */
function storeEntries(modules) {
  const store = join(modules, '.pnpm')
  return existsSync(store) ? readdirSync(store) : []
}

/** One installed copy of the driver runner, absolute. */
function runnerFiles(modules) {
  const files = []
  const direct = join(modules, CUA_DRIVER_RUNNER)
  if (existsSync(direct)) files.push(direct)
  // pnpm's isolated layout keeps each version under `.pnpm`; the top-level name is a symlink that a
  // package install may omit, so the store copies are rewritten too.
  for (const entry of storeEntries(modules)) {
    if (!entry.startsWith('@trycua+cua-driver@')) continue
    const file = join(modules, '.pnpm', entry, 'node_modules', CUA_DRIVER_RUNNER)
    if (existsSync(file) && !files.includes(file)) files.push(file)
  }
  return files
}

/**
 * Apply the rewrite to every Cua Driver runner of an installed runtime tree.
 *
 * @param modules - Absolute path of the tree's `node_modules`.
 * @returns The rewritten paths, relative to `modules` with forward slashes; empty when already patched.
 * @throws when the driver is installed and a runner stayed unrewritten, because the packaged runtime
 *   would then load its library from inside the archive and fail at activation.
 */
export function rewriteCuaDriverLibraryResolvers(modules) {
  const files = runnerFiles(modules)
  const installed = existsSync(join(modules, '@trycua')) || storeEntries(modules).some(entry => entry.startsWith('@trycua+cua-driver@'))
  if (installed && files.length === 0) {
    throw new Error(`desktop package: the Cua Driver is installed under ${modules} but its runner is missing`)
  }
  const rewritten = []
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    if (source.includes('unpackedLibraryPath(')) continue
    writeFileSync(file, PRELUDE + rewriteLibraryResolver(source, relative(modules, file)))
    rewritten.push(relative(modules, file).split(sep).join('/'))
  }
  return rewritten
}
