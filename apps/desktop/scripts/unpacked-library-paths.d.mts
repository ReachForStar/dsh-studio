/** The Cua Driver package whose modules the packaging rewrite redirects. */
export declare const CUA_DRIVER_PACKAGE: string

/**
 * Rewrite a resolved library path to its unpacked sibling.
 *
 * @param path - Absolute path a loader resolved inside the application archive.
 * @returns The unpacked path when it exists, otherwise the input unchanged.
 */
export declare function unpackedLibraryPath(path: string): string

/**
 * Rewrite one module's resolver call so its result passes through {@link unpackedLibraryPath}.
 *
 * @param source - Contents of the module.
 * @param relativePath - The module's path, named when the expected shape is absent.
 * @returns The rewritten source.
 * @throws when the resolver call is absent.
 */
export declare function rewriteLibraryResolver(source: string, relativePath: string): string

/**
 * Build the patched contents of one module.
 *
 * @param source - Original module contents.
 * @param relativePath - The module's path, named when the expected shape is absent.
 * @returns The prelude followed by the module with its resolver call redirected.
 */
export declare function patchedRunnerSource(source: string, relativePath: string): string

/**
 * Apply the rewrite to every Cua Driver module of an installed runtime tree.
 *
 * @param modules - Absolute path of the tree's `node_modules`.
 * @returns The rewritten paths relative to `modules`; empty when already done or absent.
 * @throws when the driver is installed but resolves no library the expected way.
 */
export declare function rewriteCuaDriverLibraryResolvers(modules: string): string[]
