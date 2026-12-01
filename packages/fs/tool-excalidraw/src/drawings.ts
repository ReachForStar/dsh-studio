/**
 * Drawing management for one workspace: the default drawing lives in
 * `scene.json`, named drawings live in `drawings/<id>.json`. Listing scans the
 * directory instead of keeping an index, so a drawing never goes stale when a
 * file is added or deleted by hand.
 * @module
 */

import { randomBytes } from 'node:crypto'
import { readdir, stat, unlink } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { argumentError } from './errors.ts'
import {
  DEFAULT_DRAWING_ID,
  DRAWINGS_DIRECTORY,
  loadSceneParts,
  normalizeDrawingId,
  saveSceneParts,
  sceneTarget,
  summarizeScene,
  writeScene,
  type LoadedScene,
  type SceneTarget,
  type SceneSummary,
} from './scene.ts'

/** One drawing listed by `listDrawings`. */
export interface DrawingEntry {
  id: string
  /** Absolute path of the scene file. */
  path: string
  elementCount: number
  byType: Record<string, number>
  theme: string
  bytes: number
  /** File modification time in ISO 8601, or null when the file is missing. */
  updatedAt: string | null
  error?: string
}

/** Result of `listDrawings`. */
export interface ListDrawingsResult {
  ok: true
  cwd: string
  count: number
  drawings: DrawingEntry[]
}

/** Result of `createDrawing`. */
export interface CreateDrawingResult {
  ok: true
  cwd: string
  drawing: string
  path: string
  elementCount: number
  previewSvg?: string
}

/** Result of `updateDrawing`. */
export interface UpdateDrawingResult {
  ok: true
  cwd: string
  drawing: string
  path: string
  elementCount: number
  previewSvg?: string
}

/** Result of `deleteDrawing`. */
export interface DeleteDrawingResult {
  ok: true
  cwd: string
  drawing: string
  path: string
  deleted: true
}

/** Generate an unused drawing id. */
function generatedDrawingId(): string {
  return `drawing-${randomBytes(4).toString('hex')}`
}

/** Write a scene for a drawing tool and shape the metadata result. */
function drawingResult(
  target: SceneTarget,
  id: string,
  written: { elementCount: number; previewSvg?: string },
): CreateDrawingResult {
  return {
    ok: true,
    cwd: target.workspace,
    drawing: id,
    path: target.scenePath,
    elementCount: written.elementCount,
    ...(written.previewSvg !== undefined ? { previewSvg: written.previewSvg } : {}),
  }
}

/**
 * Create a drawing. Without an explicit id a fresh `drawing-<hex>` id is
 * generated. The drawing starts empty unless `sceneJson` supplies a complete
 * scene; an existing drawing is never overwritten — the create itself is an
 * exclusive write, so two concurrent creates cannot both succeed.
 * @param workspace - workspace root.
 * @param drawing - requested id; omitted means generate one.
 * @param sceneJson - optional complete scene JSON.
 * @returns the created drawing metadata.
 */
export async function createDrawing(
  workspace: string,
  drawing?: string,
  sceneJson?: string,
): Promise<CreateDrawingResult> {
  const explicit = drawing !== undefined && drawing.trim().length > 0
  const id = explicit ? normalizeDrawingId(drawing) : generatedDrawingId()
  const target = sceneTarget(workspace, id)
  try {
    if (sceneJson !== undefined && sceneJson.length > 0) {
      const written = await writeScene(target, sceneJson, { exclusive: true, tool: 'excalidraw_create_drawing' })
      return drawingResult(target, id, written)
    }
    await saveSceneParts(target, { elements: [], appState: {}, files: {} }, { exclusive: true })
    return drawingResult(target, id, { elementCount: 0 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw argumentError(`excalidraw_create_drawing: drawing already exists: ${id}`)
    }
    throw error
  }
}

/**
 * Replace a drawing's content from a complete scene JSON string. The drawing
 * must already exist; use `createDrawing` for a new one.
 * @param workspace - workspace root.
 * @param drawing - drawing id.
 * @param sceneJson - complete scene JSON.
 * @returns the updated drawing metadata.
 */
export async function updateDrawing(
  workspace: string,
  drawing: string,
  sceneJson: string,
): Promise<UpdateDrawingResult> {
  const id = normalizeDrawingId(drawing)
  const target = sceneTarget(workspace, id)
  const existing = await loadSceneParts(target)
  if (!existing.exists) {
    throw argumentError(`excalidraw_update_drawing: drawing not found: ${id}; use excalidraw_create_drawing`)
  }
  const written = await writeScene(target, sceneJson, { tool: 'excalidraw_update_drawing' })
  return drawingResult(target, id, written)
}

/**
 * Delete a drawing file. The default drawing can be deleted too; it then reads
 * as an empty canvas until it is written again.
 * @param workspace - workspace root.
 * @param drawing - drawing id.
 * @returns the deleted path.
 */
export async function deleteDrawing(
  workspace: string,
  drawing: string,
): Promise<DeleteDrawingResult> {
  const id = normalizeDrawingId(drawing)
  const target = sceneTarget(workspace, id)
  try {
    await unlink(target.scenePath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') throw argumentError(`excalidraw_delete_drawing: drawing not found: ${id}`)
    throw error
  }
  return { ok: true, cwd: target.workspace, drawing: id, path: target.scenePath, deleted: true }
}

/** Build one list entry from an already loaded scene file. */
async function entryOf(id: string, target: SceneTarget, loaded: LoadedScene): Promise<DrawingEntry> {
  const info = await stat(target.scenePath)
  const summary: SceneSummary = summarizeScene(loaded.parts)
  const entry: DrawingEntry = {
    id,
    path: target.scenePath,
    elementCount: summary.elementCount,
    byType: summary.byType,
    theme: summary.theme,
    bytes: info.size,
    updatedAt: info.mtime.toISOString(),
  }
  if (loaded.error !== undefined) entry.error = loaded.error
  return entry
}

/**
 * List every drawing in a workspace: the default drawing first when its file
 * exists, then named drawings in id order. Files that are not valid drawing
 * ids are ignored because no tool could address them.
 * @param workspace - workspace root.
 * @returns the drawing list.
 */
export async function listDrawings(
  workspace: string,
): Promise<ListDrawingsResult> {
  const drawings: DrawingEntry[] = []
  const defaultTarget = sceneTarget(workspace)
  const defaultLoaded = await loadSceneParts(defaultTarget)
  if (defaultLoaded.exists) drawings.push(await entryOf(DEFAULT_DRAWING_ID, defaultTarget, defaultLoaded))
  let names: string[] = []
  try {
    names = await readdir(join(workspace, DRAWINGS_DIRECTORY))
  } catch (error) {
    // A missing drawings directory just means no named drawings yet.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const ids = names
    .filter(name => extname(name).toLowerCase() === '.json')
    .map(name => basename(name, extname(name)))
    .flatMap((name) => {
      try {
        // File names are not tool input: only names that round-trip through the
        // id rules could ever be addressed again.
        const id = normalizeDrawingId(name)
        return id === name && id !== DEFAULT_DRAWING_ID ? [id] : []
      } catch {
        return []
      }
    })
    .sort()
  const entries = await Promise.all(ids.map(async (id) => {
    const target = sceneTarget(workspace, id)
    return entryOf(id, target, await loadSceneParts(target))
  }))
  drawings.push(...entries)
  return { ok: true, cwd: workspace, count: drawings.length, drawings }
}
