/**
 * Point a native library loader at the unpacked copy of its own package.
 *
 * A loader that names its library with an absolute path taken from `require.resolve` receives the
 * `app.asar` path, and the system dynamic loader cannot open a file inside the archive. The files
 * themselves are unpacked beside it, so the loader only has to read from `app.asar.unpacked`.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'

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

/**
 * Apply the rewrite to the Cua Driver runner of an installed runtime tree.
 *
 * @param modules - Absolute path of the tree's `node_modules`.
 * @returns The rewritten paths relative to `modules`; empty when the driver or the rewrite is absent.
 */
export function rewriteCuaDriverLibraryResolvers(modules) {
  const file = join(modules, CUA_DRIVER_RUNNER)
  if (!existsSync(file)) return []
  const source = readFileSync(file, 'utf8')
  if (source.includes('unpackedLibraryPath(')) return []
  writeFileSync(file, PRELUDE + rewriteLibraryResolver(source, CUA_DRIVER_RUNNER))
  return [CUA_DRIVER_RUNNER]
}
