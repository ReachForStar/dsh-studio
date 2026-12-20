/**
 * Defines package-local chunk names shared by the build, Host routes, loader, publication checks and image
 * packer. All must accept the same filenames.
 * @see [What the browser loads](../README.md#what-the-browser-loads)
 * @module @deepseek-ai/dsh-client-modules/src/chunks
 */

/** File name of one package-local chunk emitted beside a package's Client entry: `client.<name>.js`. */
export const CLIENT_CHUNK_FILE = /^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/

/**
 * Specifiers one emitted client chunk's factory prologue requires. The prologue
 * is the interop block emitted ahead of the first bundled region; its calls run
 * at materialization, so every one must be a module-table row or a package-local
 * chunk whose factory the arrival script already registered.
 * @param code - one emitted client chunk.
 * @returns the required specifiers, in emission order.
 */
export function prologueRequires(code: string): string[] {
  const firstRegion = code.indexOf('//#region')
  const prologue = firstRegion === -1 ? code : code.slice(0, firstRegion)
  return [...prologue.matchAll(/^[\t ]*(?:var|let|const) [A-Za-z_$][\w$]* = require\("([^"]+)"\);\r?$/gmu)]
    .map(match => match[1] as string)
}
