/**
 * Point a native library loader at the unpacked copy of its own package.
 *
 * A loader that names its library with an absolute path taken from `require.resolve` receives the
 * `app.asar` path, and the system dynamic loader cannot open a file inside the archive. The files
 * themselves are unpacked beside it, so the loader only has to read from `app.asar.unpacked`.
 */

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** The Cua Driver package whose modules resolve the SDK library from its platform package. */
export const CUA_DRIVER_PACKAGE = '@trycua/cua-driver'

/** Marker separating the archive path from the directory holding its unpacked files. */
const PACKED = `${sep}app.asar${sep}`
const UNPACKED = `${sep}app.asar.unpacked${sep}`

/** A resolver call whose result becomes a library path, under either binding name the package uses. */
const RESOLVED = /const (?:sdkLibrary|libPath) = (resolveLibPath\(\{[\s\S]*?\}\));/u

/** Definition the rewritten module needs, injected ahead of its own imports. */
const PRELUDE = `import { existsSync as __existsSync } from "node:fs";
import { sep as __sep } from "node:path";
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
 * Rewrite one module's resolver call so its result passes through {@link unpackedLibraryPath}.
 *
 * @param source - Contents of the module.
 * @param relativePath - The module's path, named when the expected shape is absent.
 * @returns The rewritten source.
 * @throws when the resolver call is absent, because the package changed shape and the library would
 *   otherwise be loaded from inside the archive again.
 */
export function rewriteLibraryResolver(source, relativePath) {
  if (!RESOLVED.test(source)) {
    throw new Error(`desktop package: ${relativePath} no longer resolves its library the expected way`)
  }
  return source.replace(
    new RegExp(RESOLVED.source, 'gu'),
    (_match, call) => `const ${/const (\w+)/u.exec(_match)[1]} = unpackedLibraryPath(${call});`,
  )
}

/**
 * Build the patched contents of one module.
 *
 * @param source - Original module contents.
 * @param relativePath - The module's path, named when the expected shape is absent.
 * @returns The prelude followed by the module with its resolver call redirected.
 */
export function patchedRunnerSource(source, relativePath) {
  return PRELUDE + rewriteLibraryResolver(source, relativePath)
}

/** Directory names pnpm keeps under a tree's store, empty when the tree has no store. */
function storeEntries(modules) {
  const store = join(modules, '.pnpm')
  return existsSync(store) ? readdirSync(store) : []
}

/** Every JavaScript module of one installed package copy. */
function packageModules(packageDir) {
  const modules = []
  const visit = (directory) => {
    if (!existsSync(directory)) return
    for (const entry of readdirSync(directory)) {
      const path = join(directory, entry)
      if (statSync(path).isDirectory()) visit(path)
      else if (entry.endsWith('.js')) modules.push(path)
    }
  }
  visit(join(packageDir, 'dist'))
  return modules
}

/**
 * Every installed copy of the Cua Driver, absolute.
 *
 * The store copies are rewritten too: pnpm's isolated layout keeps each version under `.pnpm`, and
 * the top-level name is a link a package install may resolve to that copy.
 */
function driverPackages(modules) {
  const packages = []
  const direct = join(modules, CUA_DRIVER_PACKAGE)
  if (existsSync(direct)) packages.push(direct)
  for (const entry of storeEntries(modules)) {
    if (!entry.startsWith('@trycua+cua-driver@')) continue
    const copy = join(modules, '.pnpm', entry, 'node_modules', CUA_DRIVER_PACKAGE)
    if (existsSync(copy) && !packages.includes(copy)) packages.push(copy)
  }
  return packages
}

/**
 * Apply the rewrite to every Cua Driver module of an installed runtime tree.
 *
 * @param modules - Absolute path of the tree's `node_modules`.
 * @returns The rewritten paths, relative to `modules` with forward slashes; empty when already done.
 * @throws when the driver is installed but no module carries a resolver call, because the packaged
 *   runtime would then load its library from inside the archive and fail at activation.
 */
export function rewriteCuaDriverLibraryResolvers(modules) {
  const packages = driverPackages(modules)
  const all = packages.flatMap(packageModules)
  const already = all.filter(file => readFileSync(file, 'utf8').includes('unpackedLibraryPath('))
  const resolvable = all.filter(file => RESOLVED.test(readFileSync(file, 'utf8')))
  if (packages.length > 0 && resolvable.length === 0 && already.length === 0) {
    throw new Error(`desktop package: the Cua Driver under ${modules} resolves no library the expected way`)
  }
  const rewritten = []
  for (const file of resolvable) {
    writeFileSync(file, patchedRunnerSource(readFileSync(file, 'utf8'), relative(modules, file)))
    rewritten.push(relative(modules, file).split(sep).join('/'))
  }
  return rewritten
}
