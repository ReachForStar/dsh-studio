/**
 * Model-facing Excalidraw whiteboard tools. The agent reads and edits the
 * workspace canvas scene (`<workspace>/.dsh/excalidraw/scene.json`, shared with
 * the Web canvas tab) and the named drawings next to it. All tools derive the
 * target workspace from the calling agent's session; a caller with no owning
 * workspace is rejected with `EXCALIDRAW_NO_WORKSPACE`.
 *
 * Seventeen tools cover four layers:
 *
 *  - scene: `excalidraw_read`, `excalidraw_write`, `excalidraw_draw`,
 *    `excalidraw_import`, `excalidraw_export` (svg/png via Excalidraw's own
 *    exporter in a local headless Chrome; `excalidraw` needs no browser).
 *  - drawings: `excalidraw_create_drawing`, `excalidraw_get_drawing`,
 *    `excalidraw_update_drawing`, `excalidraw_delete_drawing`,
 *    `excalidraw_list_drawings`.
 *  - elements and layout: `excalidraw_element_create`, `excalidraw_element_get`,
 *    `excalidraw_element_update`, `excalidraw_element_delete`,
 *    `excalidraw_layout`.
 *  - media: `excalidraw_add_image`, `excalidraw_screenshot`.
 * @module
 */

import Schema from '@deepseek-ai/schemastery'
import type { Context } from '@deepseek-ai/cordis'
// Type-only: pulls the tools registry Context merge (ctx.tools).
import type {} from '@deepseek-ai/dsh-tools'
import { shutdownRenderer } from './scene.ts'
import { registerDrawingTools } from './plugin/drawings.ts'
import { registerElementTools } from './plugin/elements.ts'
import { registerLayoutTools } from './plugin/layout.ts'
import { registerMediaTools } from './plugin/media.ts'
import { registerSceneTools } from './plugin/scene.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'tool-excalidraw'

/** Services required by the Excalidraw tools. */
export const inject = ['tools']

/** Deployment settings for the tool row. */
export interface Config {
  /** Chrome/Chromium executable used for SVG/PNG export and screenshots; detected when omitted. */
  chromePath?: string
}

/** Validate the optional browser override before any tool registers. */
export const Config: Schema<Config> = Schema.object({
  chromePath: Schema.string().description('Chrome/Chromium executable for SVG and PNG rendering; detected when omitted.'),
})

export { argumentError, EXCALIDRAW_ERROR_CODES, ExcalidrawToolError, workspaceError, type ExcalidrawErrorCode } from './errors.ts'
export { addImage, createElements, deleteElements, getElement, LAYOUT_ACTIONS, layoutScene, updateElement, type LayoutAction } from './elements.ts'
export { createDrawing, deleteDrawing, listDrawings, updateDrawing } from './drawings.ts'
export {
  DEFAULT_DRAWING_ID,
  describeScene,
  DRAWABLE_TYPES,
  drawScene,
  exportScene,
  importScene,
  normalizeDrawingId,
  readScene,
  saveSceneParts,
  SCENE_DIRECTORY,
  SCENE_RELATIVE,
  sceneTarget,
  sceneToSvg,
  screenshotScene,
  sanitizeScene,
  summarizeScene,
  writeScene,
  type ExportFormat,
  type SceneTarget,
} from './scene.ts'

/**
 * Register the Excalidraw tools into the composed tool registry and release the
 * shared browser when the fiber unloads.
 * @param ctx - Host context with the tools and workspaceRegistry services.
 * @param config - browser executable override.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.effect(() => {
    const disposers = [
      ...registerSceneTools(ctx, config),
      ...registerDrawingTools(ctx),
      ...registerElementTools(ctx),
      ...registerLayoutTools(ctx),
      ...registerMediaTools(ctx, config),
    ]
    return () => {
      for (const dispose of disposers) dispose()
      // Unload only closes a browser that an export already started.
      void shutdownRenderer()
    }
  }, 'tool-excalidraw: canvas tools')
}
