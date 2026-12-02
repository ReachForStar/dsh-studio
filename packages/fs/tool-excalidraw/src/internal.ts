/**
 * Scene, drawing, element and error helpers the whiteboard tools share with the
 * Web canvas host service. The Loader reads only `name`, `inject`, `Config` and
 * `apply` from `./index.ts`, so a value another package imports lives on this
 * `/internal` subpath instead of on the plugin entry.
 * @module @reachforstar/dsh-tool-excalidraw/internal
 */

export { argumentError, EXCALIDRAW_ERROR_CODES, workspaceError, type ExcalidrawErrorCode } from './errors.ts'
export {
  addImage,
  createElements,
  deleteElements,
  getElement,
  LAYOUT_ACTIONS,
  layoutScene,
  updateElement,
  type LayoutAction,
} from './elements.ts'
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
