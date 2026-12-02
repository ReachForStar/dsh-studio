import { defineConfig } from 'tsdown'

/**
 * `internal` is the seam the following V4→V5 edge imports instead of this package's public entry.
 * Each entry is bundled on its own: a single shared chunk would place an extra file in `lib/`,
 * which the published file list does not carry.
 */
const shared = {
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
} as const

export default defineConfig([
  { ...shared, entry: { index: 'lib/types/index.js' } },
  { ...shared, entry: { internal: 'lib/types/internal.js' } },
])
