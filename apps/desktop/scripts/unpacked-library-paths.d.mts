/** The Cua Driver runner whose library path the packaging rewrite redirects. */
export declare const CUA_DRIVER_RUNNER: string

/**
 * Rewrite a resolved library path to its unpacked sibling.
 *
 * @param path - Absolute path a loader resolved inside the application archive.
 * @returns The unpacked path when it exists, otherwise the input unchanged.
 */
export declare function unpackedLibraryPath(path: string): string

/**
 * Rewrite one runner's resolver call so its result passes through {@link unpackedLibraryPath}.
 *
 * @param source - Contents of the runner.
 * @param relativePath - The runner's path, named when the expected shape is absent.
 * @returns The rewritten source.
 * @throws when the resolver call is absent.
 */
export declare function rewriteLibraryResolver(source: string, relativePath: string): string

/**
 * Apply the rewrite to the Cua Driver runner of an installed runtime tree.
 *
 * @param modules - Absolute path of the tree's `node_modules`.
 * @returns The rewritten paths relative to `modules`; empty when the driver or the rewrite is absent.
 */
export declare function rewriteCuaDriverLibraryResolvers(modules: string): string[]
