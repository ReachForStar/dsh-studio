/**
 * Physical resolution for the dependency stylesheets that Client sources import by bare specifier, shared by the Client
 * build preset (`tsdown.client.ts`) and `verify-client-packages` so the files the build compiles and the files the
 * gate reads never diverge.
 *
 * A dependency may ship a stylesheet that its `exports` map hides from Node: `@excalidraw/excalidraw` publishes
 * `./index.css` only under the `development` and `production` conditions and declares no `default`, so `require.resolve`
 * rejects both that subpath and the file the build compiles (`dist/prod/index.css`) with
 * `ERR_PACKAGE_PATH_NOT_EXPORTED`. Resolution therefore asks the package exports first and, when they reject the
 * specifier, appends the subpath to the package root that holds `package.json` — the same file the bundler reads.
 */

import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve as resolvePath } from 'node:path'

/** One bare stylesheet specifier resolved to its physical file, named with the package root it came from. */
export interface DependencyStylesheet {
  /** Absolute physical path of the stylesheet. */
  readonly file: string
  /** Package name the specifier names, the part the exports map answers for. */
  readonly package: string
  /** Package-relative subpath the specifier names; empty for a specifier that is a package name alone. */
  readonly subpath: string
}

/**
 * Split a bare specifier into the package name resolution answers and the subpath inside the package.
 * @param specifier - bare module specifier.
 * @returns The package name and subpath; undefined when the specifier names no subpath.
 */
function packageSubpath(specifier: string): { readonly package: string; readonly subpath: string } | undefined {
  const scoped = specifier.startsWith('@')
  const firstSlash = specifier.indexOf('/')
  const secondSlash = scoped ? specifier.indexOf('/', firstSlash + 1) : -1
  const end = scoped && secondSlash > 0 ? secondSlash : firstSlash
  if (end < 0) return undefined
  return { package: specifier.slice(0, end), subpath: specifier.slice(end + 1) }
}

/**
 * Locate the physical file behind a specifier whose exports map rejects it: resolve the package name through the
 * importer's own node_modules chain, walk up to the directory holding `package.json`, then append the subpath.
 * @param require - Resolver anchored at the importing module.
 * @param names - Package name and subpath split from the specifier.
 * @returns The absolute physical path, or undefined when the package itself does not resolve.
 */
function physicalStylesheet(
  require: ReturnType<typeof createRequire>,
  names: { readonly package: string; readonly subpath: string },
): string | undefined {
  let directory: string
  try {
    directory = dirname(require.resolve(names.package))
  } catch {
    // The package name itself is unresolvable, so no file behind it can be read.
    return undefined
  }
  while (!existsSync(join(directory, 'package.json'))) {
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
  return resolvePath(directory, names.subpath)
}

/**
 * Resolve a bare stylesheet specifier to the physical file the Client build compiles: through the package exports
 * first, then through the package root when the exports map hides the subpath.
 * @param source - Bare specifier ending in `.css`.
 * @param importer - Absolute path of the importing module, or of a file in the importing package (`package.json` when
 *   the caller has no module path); the package name resolves through that file's node_modules chain.
 * @returns The physical stylesheet path and the package root it was resolved from.
 * @throws The exports rejection when the package name resolves but names no readable file behind the subpath.
 */
export function resolveDependencyStylesheet(source: string, importer: string | undefined): DependencyStylesheet {
  const require = createRequire(importer ?? import.meta.url)
  const names = packageSubpath(source)
  try {
    return { file: require.resolve(source), package: names?.package ?? source, subpath: names?.subpath ?? '' }
  } catch (error) {
    if (names === undefined) throw error
    const file = physicalStylesheet(require, names)
    if (file === undefined) throw error
    return { file, package: names.package, subpath: names.subpath }
  }
}
