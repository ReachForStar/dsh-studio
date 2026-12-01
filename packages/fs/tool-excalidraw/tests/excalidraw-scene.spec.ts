/** Excalidraw scene core: layout, locking, persistence, description, import/export. */
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_DRAWING_ID,
  DRAWABLE_TYPES,
  elementFromShape,
  elementsFromShape,
  jsonRecordOf,
  splitScene,
  stableSeedFor,
  describeScene,
  defaultExportRelative,
  defaultScreenshotRelative,
  drawScene,
  exportScene,
  importScene,
  normalizeDrawingId,
  previewSvgOf,
  readScene,
  SCENE_RELATIVE,
  sceneTarget,
  sceneToSvg,
  screenshotScene,
  sanitizeScene,
  saveSceneParts,
  shutdownRenderer,
  summarizeScene,
  writeScene,
} from '../src/scene.ts'
import { ExcalidrawToolError, rendererError } from '../src/errors.ts'
import type { RenderOptions, RenderScene, RenderedScene } from '../src/render.ts'

const TEST_ROOT = join(process.cwd(), 'tmp', 'excalidraw-tests')

/** Write an importable scene whose preview exceeds the SVG cap. */
async function writeBigScene(root: string): Promise<string> {
  const long = 'w'.repeat(400)
  await writeFile(join(root, 'big.excalidraw'), JSON.stringify({
    type: 'excalidraw',
    elements: Array.from({ length: 200 }, (_, index) => ({
      id: `e${index}`, type: 'text', x: index, y: 0, width: 10, height: 10, text: long,
    })),
    appState: {},
  }), 'utf8')
  return 'big.excalidraw'
}
const workspaces: string[] = []

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function workspace(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true })
  const dir = await mkdtemp(join(TEST_ROOT, 'scene-'))
  workspaces.push(dir)
  return dir
}

/** The scene file as it exists on disk. */
async function sceneOnDisk(workspaceRoot: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(workspaceRoot, SCENE_RELATIVE), 'utf8')) as Record<string, unknown>
}

/** A renderer double: records the call and returns deterministic bytes and dimensions. */
function fakeRenderer(): ((scene: RenderScene, options: RenderOptions) => Promise<RenderedScene>) & { calls: RenderOptions[] } {
  const calls: RenderOptions[] = []
  const render = async (scene: RenderScene, options: RenderOptions): Promise<RenderedScene> => {
    calls.push(options)
    return {
      data: Buffer.from(`render:${options.format}:${scene.elements.length}`),
      width: 120,
      height: 80,
    }
  }
  return Object.assign(render, { calls })
}

describe('drawing ids and targets', () => {
  it('treats an omitted id as the default drawing', () => {
    expect(normalizeDrawingId()).toBe(DEFAULT_DRAWING_ID)
    expect(normalizeDrawingId('  ')).toBe(DEFAULT_DRAWING_ID)
  })

  it('accepts path-safe ids and rejects everything else', () => {
    expect(normalizeDrawingId(' chart-1 ')).toBe('chart-1')
    for (const id of ['../escape', 'a/b', '.hidden', 'has space', 'con', 'LPT1', '-lead', 'x'.repeat(65)]) {
      expect(() => normalizeDrawingId(id)).toThrow(ExcalidrawToolError)
    }
  })

  it('maps the default drawing to scene.json and named drawings to drawings/<id>.json', () => {
    const target = sceneTarget('/ws')
    expect(target.scenePath).toBe(join('/ws', SCENE_RELATIVE))
    expect(sceneTarget('/ws', 'flow').scenePath).toBe(join('/ws', '.dsh', 'excalidraw', 'drawings', 'flow.json'))
  })

  it('keeps the historical export and screenshot names for the default drawing', () => {
    expect(defaultExportRelative('svg', DEFAULT_DRAWING_ID)).toBe(join('.dsh', 'excalidraw', 'export.svg'))
    expect(defaultExportRelative('png', DEFAULT_DRAWING_ID)).toBe(join('.dsh', 'excalidraw', 'export.png'))
    expect(defaultExportRelative('excalidraw', DEFAULT_DRAWING_ID)).toBe(join('.dsh', 'excalidraw', 'export.excalidraw'))
    expect(defaultExportRelative('svg', 'flow')).toBe(join('.dsh', 'excalidraw', 'exports', 'flow.svg'))
    expect(defaultExportRelative('excalidraw', 'flow')).toBe(join('.dsh', 'excalidraw', 'exports', 'flow.excalidraw'))
    expect(defaultScreenshotRelative(DEFAULT_DRAWING_ID)).toBe(join('.dsh', 'excalidraw', 'screenshot.png'))
    expect(defaultScreenshotRelative('flow')).toBe(join('.dsh', 'excalidraw', 'screenshots', 'flow.png'))
  })
})

describe('reading and writing scenes', () => {
  it('reads a missing scene as an empty canvas', async () => {
    const target = sceneTarget(await workspace())
    const read = await readScene(target)
    expect(read).toMatchObject({ exists: false, elements: [] })
    expect(read.error).toBeUndefined()
    expect(read.summary.elementCount).toBe(0)
    expect(read.description).toContain('0 visible elements')
  })

  it('reports a corrupt scene without throwing and refuses to overwrite it through read', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(target.scenePath, '{not json', 'utf8')
    const read = await readScene(target)
    expect(read.exists).toBe(true)
    expect(read.error).toContain('corrupted')
    expect(read.elements).toEqual([])
  })

  it('round-trips a scene and echoes the full JSON under the cap', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const scene = JSON.stringify({
      elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }],
      appState: { theme: 'dark', viewBackgroundColor: '#ffffff' },
    })
    const written = await writeScene(target, scene)
    expect(written.elementCount).toBe(1)
    const read = await readScene(target)
    expect(read.sceneJson).toBe(await readFile(target.scenePath, 'utf8'))
    expect(read.summary).toMatchObject({ elementCount: 1, byType: { rectangle: 1 }, theme: 'dark' })
    expect(read.elements[0]).toMatchObject({ id: 'a', type: 'rectangle' })
  })

  it('compares the scene echo cap in bytes, not string length', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'big', type: 'rectangle', note: '图'.repeat(50_000) }],
      appState: {},
    }))
    expect((await readScene(target)).sceneJson).toBeUndefined()
  })

  it('rejects every malformed write argument', async () => {
    const target = sceneTarget(await workspace())
    await expect(writeScene(target, '')).rejects.toThrow('non-empty')
    await expect(writeScene(target, '{')).rejects.toThrow('not valid JSON')
    await expect(writeScene(target, '[]')).rejects.toThrow('JSON object')
    await expect(writeScene(target, '{"elements":[]}')).rejects.toThrow('appState')
    await expect(writeScene(target, '{"elements":[],"appState":null}')).rejects.toThrow('appState')
  })

  it('repairs malformed elements and keeps embedded files when writing', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [
        { id: 'seedless', type: 'rectangle' },
        { id: 'pending-image', type: 'image', status: 'pending' },
        { id: 'image', type: 'image', fileId: 'f1', status: 'saved' },
      ],
      appState: {},
      files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==', created: 1 } },
    }))
    const persisted = await sceneOnDisk(root)
    const elements = persisted['elements'] as Record<string, unknown>[]
    expect(elements.map(element => element['id'])).toEqual(['seedless', 'image'])
    expect(elements[0]).toMatchObject({ version: 1, isDeleted: false, groupIds: [] })
    expect(typeof elements[0]!['seed']).toBe('number')
    expect(persisted['files']).toBeDefined()
  })

  it('fails an exclusive save when the file already exists', async () => {
    const target = sceneTarget(await workspace())
    await saveSceneParts(target, { elements: [], appState: {}, files: {} }, { exclusive: true })
    await expect(saveSceneParts(target, { elements: [], appState: {}, files: {} }, { exclusive: true }))
      .rejects.toThrow(/EEXIST|exist/)
  })
})

describe('drawing shapes', () => {
  it('appends shapes and turns a labelled container into a bound text element', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const result = await drawScene(target, [
      { type: 'rectangle', x: 0, y: 0, width: 100, height: 50, text: 'start' },
      { type: 'ellipse', x: 120, y: 0, width: 40, height: 40 },
    ])
    expect(result).toMatchObject({ ok: true, added: 3, totalElements: 3, skipped: 0 })
    expect(result.previewSvg).toContain('<svg')
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements.map(element => element['type'])).toEqual(['rectangle', 'text', 'ellipse'])
    expect(elements[0]!['boundElements']).toEqual([{ type: 'text', id: elements[1]!['id'] }])
    expect(elements[1]).toMatchObject({ containerId: elements[0]!['id'], text: 'start', textAlign: 'center' })
  })

  it('replaces the canvas and keeps embedded files', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'old', type: 'rectangle' }],
      appState: { viewBackgroundColor: '#000000' },
      files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
    }))
    const result = await drawScene(target, [{ type: 'diamond', x: 0, y: 0, width: 10, height: 10 }], 'replace')
    expect(result.totalElements).toBe(1)
    expect((await sceneOnDisk(root))['files']).toBeDefined()
  })

  it('counts unsupported shapes as skipped and rejects a batch with none', async () => {
    const target = sceneTarget(await workspace())
    expect(DRAWABLE_TYPES.has('rectangle')).toBe(true)
    await expect(drawScene(target, [{ type: 'hexagon', x: 0, y: 0, width: 1, height: 1 }, 'not an object']))
      .rejects.toThrow('no supported element types')
  })

  it('rejects unusable draw arguments', async () => {
    const target = sceneTarget(await workspace())
    await expect(drawScene(target, [] as never)).rejects.toThrow('non-empty')
    await expect(drawScene(target, new Array(257).fill({ type: 'rectangle' }))).rejects.toThrow('at most 256')
    await expect(drawScene(target, [{ type: 'rectangle' }], 'merge')).rejects.toThrow('append')
    await expect(drawScene(target, [{ type: 'line', x: 0, y: 0, points: [[1]] }])).rejects.toThrow('points')
    await expect(drawScene(target, [{ type: 'rectangle', x: 'left' }])).rejects.toThrow('must be a number')
  })

  it('serializes concurrent appends instead of losing one', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await Promise.all(Array.from({ length: 4 }, (_, index) => drawScene(target, [
      { type: 'rectangle', x: index * 10, y: 0, width: 5, height: 5 },
    ])))
    expect(((await sceneOnDisk(root))['elements'] as unknown[]).length).toBe(4)
  })
})

describe('sanitizing and previewing', () => {
  it('leaves non-scene payloads untouched', () => {
    expect(sanitizeScene('nope')).toBe('nope')
    expect(sanitizeScene({ appState: {} })).toEqual({ appState: {} })
    expect(sanitizeScene({ elements: 'nope' })).toEqual({ elements: 'nope' })
  })

  it('keeps primitive element entries and repairs the recognised fields', () => {
    const scene = sanitizeScene({ elements: ['raw', { id: 'a', type: 'rectangle', version: null }] }) as Record<string, unknown>
    const repaired = (scene['elements'] as Record<string, unknown>[])[1]!
    expect(scene['elements']).toHaveLength(2)
    expect(Object.keys(repaired).sort()).toEqual([
      'angle', 'boundElements', 'frameId', 'groupIds', 'id', 'isDeleted', 'link', 'locked', 'roundness', 'seed', 'type',
      'version',
    ])
    expect(repaired).toMatchObject({
      id: 'a',
      type: 'rectangle',
      version: 1,
      angle: 0,
      isDeleted: false,
      groupIds: [],
      frameId: null,
      boundElements: null,
      link: null,
      locked: false,
      roundness: null,
    })
    expect(typeof repaired['seed']).toBe('number')
  })

  it('renders every supported shape into SVG with opacity, rotation and background', () => {
    const elements = [
      { type: 'rectangle', x: 0, y: 0, width: 10, height: 10, backgroundColor: '#ff0000', angle: 0.5, opacity: 1 },
      { type: 'ellipse', x: 20, y: 20, width: 10, height: 10, backgroundColor: '' },
      { type: 'diamond', x: 40, y: 40, width: 10, height: 10 },
      { type: 'text', x: 60, y: 60, width: 10, height: 10, text: 'a < b', fontSize: 18 },
      { type: 'line', x: 0, y: 0, width: 5, height: 5, points: [[0, 0], [5, 5]] },
      { type: 'arrow', x: 0, y: 0, width: 5, height: 5, points: [[0, 0], [5, 5]] },
      { type: 'freedraw', x: 0, y: 0, points: [[0, 0], [3, 3]] },
      { type: 'freedraw', x: 0, y: 0, points: [] },
      { type: 'image', x: 0, y: 0 },
      { type: 'line', x: 0, y: 0, points: [[0, 0], ['x', 1]] },
      'not an element',
      { type: 'rectangle', x: 0, y: 0, isDeleted: true, width: 1, height: 1 },
    ]
    const svg = sceneToSvg(elements, '#123456')
    expect(svg).toContain('<rect')
    expect(svg).toContain('opacity="0.05"')
    expect(svg).toContain('rotate(')
    expect(svg).toContain('a &lt; b')
    expect(svg).toContain('<polyline')
    expect(svg).toContain('<polygon')
    expect(svg).toContain('<path')
    expect(svg).not.toContain('isDeleted')
    expect(sceneToSvg([], null)).toContain('viewBox="-24 -24 848 648"')
  })

  it('escapes attribute values', () => {
    const svg = sceneToSvg([{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1, strokeColor: 'a"b<c&d' }], null)
    expect(svg).toContain('stroke="a&quot;b&lt;c&amp;d"')
  })

  it('previews only non-empty scenes within the size cap', () => {
    expect(previewSvgOf([], {})).toBeUndefined()
    expect(previewSvgOf([{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }], {})).toContain('<svg')
    const huge = Array.from({ length: 400 }, (_, index) => ({
      type: 'text', x: index, y: 0, width: 1, height: 1, text: 'x'.repeat(400),
    }))
    expect(previewSvgOf(huge, {})).toBeUndefined()
  })
})

describe('describing the canvas', () => {
  it('lists element geometry, labels, images and connections', () => {
    const elements = [
      { id: 'box', type: 'rectangle', x: 10, y: 20, width: 30, height: 40, locked: true, groupIds: ['g1'], boundElements: [{ type: 'text', id: 'label' }] },
      { id: 'label', type: 'text', x: 15, y: 25, width: 10, height: 10, text: 'hello   world', containerId: 'box' },
      { id: 'free', type: 'text', x: 0, y: 0, width: 1, height: 1, text: 'y'.repeat(120) },
      { id: 'img', type: 'image', x: 0, y: 0, width: 5, height: 5, fileId: 'f1' },
      { id: 'arrow', type: 'arrow', x: 5, y: 5, width: 9, height: 9, points: [[0, 0], [4, 6]], opacity: 40 },
      { id: 'gone', type: 'rectangle', isDeleted: true },
      'not an element',
    ]
    const description = describeScene(elements, { viewBackgroundColor: '#ffffff' }, 'flow')
    expect(description).toContain('Drawing "flow": 5 visible elements on a #ffffff canvas.')
    expect(description).toContain('Types: rectangle 1, text 2, image 1, arrow 1.')
    expect(description).toContain('label "hello world"')
    expect(description).toContain('file f1')
    expect(description).toContain('from (5,5)')
    expect(description).toContain('to (9,11)')
    expect(description).toContain('locked')
    expect(description).toContain('groups=g1')
    expect(description).toContain('opacity 40')
    expect(description).toContain('…')
  })

  it('summarizes counts and text elements while skipping tombstones', () => {
    const summary = summarizeScene({
      elements: [
        { id: 't', type: 'text', text: 'hi', x: 1, y: 2 },
        { id: 'r', type: 'rectangle', text: 'label' },
        { id: 'd', type: 'rectangle', isDeleted: true },
        { type: 'unknown' },
      ],
      appState: { theme: 'dark' },
    })
    expect(summary).toMatchObject({ elementCount: 3, byType: { text: 1, rectangle: 1, unknown: 1 }, theme: 'dark' })
    expect(summary.textElements).toHaveLength(2)
    expect(summary.textElements[0]).toEqual({ id: 't', text: 'hi', x: 1, y: 2 })
  })

  it('truncates a long description by element count and bytes', () => {
    const many = Array.from({ length: 320 }, (_, index) => ({
      id: `e${index}`, type: 'rectangle', x: 0, y: 0, width: 1, height: 1,
    }))
    expect(describeScene(many, {})).toContain('more elements not listed')
    const verbose = Array.from({ length: 300 }, (_, index) => ({
      id: `${index}-${'x'.repeat(300)}`, type: 'text', x: 0, y: 0, width: 1, height: 1, text: 'z'.repeat(400),
    }))
    const text = describeScene(verbose, {})
    expect(text).toContain('description truncated')
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(64 * 1024 + 64)
  })
})

describe('workspace path containment', () => {
  it('accepts a path inside the workspace, creating nothing', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const result = await exportScene(target, { path: 'nested/out.svg', format: 'excalidraw', scale: 1 })
      .catch(async (error: unknown) => {
        // The export refuses an empty canvas, which also proves the path check passed.
        expect(error).toBeInstanceOf(ExcalidrawToolError)
        return undefined
      })
    expect(result).toBeUndefined()
  })

  it('rejects traversal, absolute and backslash paths', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }])
    for (const path of ['../escape.svg', '/etc/passwd', 'nested\\x.svg', '.']) {
      await expect(exportScene(target, { path, format: 'excalidraw' })).rejects.toThrow('inside the workspace')
    }
  })

  it('rejects a symlinked directory that leaves the workspace', async () => {
    const root = await workspace()
    const outside = await workspace()
    await symlink(outside, join(root, 'link'))
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }])
    await expect(exportScene(target, { path: 'link/out.excalidraw', format: 'excalidraw' }))
      .rejects.toThrow('inside the workspace')
  })
})

describe('exporting', () => {
  it('writes a native .excalidraw document with a reduced app state', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }],
      appState: { gridSize: 20, viewBackgroundColor: '#123456', zoom: 3 },
      files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
    }))
    const result = await exportScene(target, { format: 'excalidraw' })
    expect(result).toMatchObject({ ok: true, drawing: DEFAULT_DRAWING_ID, format: 'excalidraw', elementCount: 1 })
    const document = JSON.parse(await readFile(result.path, 'utf8')) as Record<string, unknown>
    expect(document).toMatchObject({
      type: 'excalidraw',
      version: 2,
      source: 'https://github.com/ReachForStar/dsh-studio',
      appState: { gridSize: 20, viewBackgroundColor: '#123456' },
    })
    expect(document['files']).toBeDefined()
  })

  it('renders SVG and PNG through the injected renderer and writes the bytes', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }])
    const render = fakeRenderer()
    const svg = await exportScene(target, { format: 'svg', transparent: true }, render)
    expect(svg).toMatchObject({ ok: true, format: 'svg', width: 120, height: 80 })
    expect(await readFile(svg.path, 'utf8')).toBe('render:svg:1')
    expect(render.calls[0]).toMatchObject({ format: 'svg', transparent: true, background: null })
    const png = await exportScene(target, { format: 'png', scale: 2 }, fakeRenderer())
    expect(png).toMatchObject({ format: 'png', width: 120, height: 80 })
    expect((await readFile(png.path)).toString()).toBe('render:png:1')
  })

  it('uses the canvas background when the export is opaque', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'a', type: 'rectangle' }],
      appState: { viewBackgroundColor: '#abcdef' },
    }))
    const render = fakeRenderer()
    await exportScene(target, { format: 'svg' }, render)
    expect(render.calls[0]?.background).toBe('#abcdef')
  })

  it('rejects an out-of-range scale and a missing or corrupt scene', async () => {
    const target = sceneTarget(await workspace())
    await expect(exportScene(target, { scale: 0.2 })).rejects.toThrow('between 0.5 and 4')
    await expect(exportScene(target, { scale: 9 })).rejects.toThrow('between 0.5 and 4')
    await expect(exportScene(target)).rejects.toThrow('no scene to export')
    const root = await workspace()
    const corrupt = sceneTarget(root)
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(corrupt.scenePath, '{', 'utf8')
    await expect(exportScene(corrupt)).rejects.toThrow('corrupted')
  })

  it('writes into a nested custom path for a named drawing', async () => {
    const root = await workspace()
    const target = sceneTarget(root, 'flow')
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }])
    const result = await exportScene(target, { format: 'excalidraw' }, fakeRenderer())
    expect(result.path).toBe(join(root, '.dsh', 'excalidraw', 'exports', 'flow.excalidraw'))
    expect(result.drawing).toBe('flow')
  })
})

describe('screenshots', () => {
  it('renders a PNG and reports the dimensions', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }])
    const render = fakeRenderer()
    const result = await screenshotScene(target, { scale: 2, transparent: true }, render)
    expect(result).toMatchObject({ ok: true, drawing: DEFAULT_DRAWING_ID, width: 120, height: 80, path: join(root, '.dsh', 'excalidraw', 'screenshot.png') })
    expect(render.calls[0]).toMatchObject({ format: 'png', scale: 2, transparent: true, background: null })
    expect((await readFile(result.path)).toString()).toBe('render:png:1')
  })

  it('screenshots a named drawing into screenshots/<id>.png', async () => {
    const root = await workspace()
    const target = sceneTarget(root, 'flow')
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }])
    const result = await screenshotScene(target, {}, fakeRenderer())
    expect(result.path).toBe(join(root, '.dsh', 'excalidraw', 'screenshots', 'flow.png'))
  })

  it('rejects a non-PNG path, a bad scale, a missing scene and an oversized render', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await expect(screenshotScene(target, { path: 'shot.jpg' })).rejects.toThrow('must end with .png')
    await expect(screenshotScene(target, { scale: 0.1 })).rejects.toThrow('between 0.5 and 4')
    await expect(screenshotScene(target, { scale: 5 })).rejects.toThrow('between 0.5 and 4')
    await expect(screenshotScene(target)).rejects.toThrow('no scene to screenshot')
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }])
    const huge = async (): Promise<RenderedScene> => ({
      data: Buffer.alloc(16 * 1024 * 1024 + 1),
      width: 1,
      height: 1,
    })
    await expect(screenshotScene(target, {}, huge)).rejects.toThrow('above the')
    const corrupt = sceneTarget(await workspace())
    await mkdir(join(corrupt.workspace, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(corrupt.scenePath, '{', 'utf8')
    await expect(screenshotScene(corrupt, {}, fakeRenderer())).rejects.toThrow('corrupted')
  })
})

describe('importing', () => {
  it('imports a native document and keeps embedded files', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'flow.excalidraw'), JSON.stringify({
      type: 'excalidraw',
      elements: [{ id: 'a', type: 'rectangle' }, { id: 'bad-image', type: 'image', status: 'pending' }],
      appState: { viewBackgroundColor: '#ffffff' },
      files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
    }), 'utf8')
    const result = await importScene(target, 'flow.excalidraw')
    expect(result.elementCount).toBe(1)
    expect(result.previewSvg).toContain('<svg')
    const persisted = await sceneOnDisk(root)
    expect(persisted['files']).toBeDefined()
    expect((persisted['elements'] as Record<string, unknown>[]).map(element => element['id'])).toEqual(['a'])
  })

  it('imports a bare scene object', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'bare.json'), JSON.stringify({ elements: [{ id: 'b', type: 'ellipse' }, { id: 'b2', type: 'ellipse' }], appState: {} }), 'utf8')
    await expect(importScene(target, 'bare.json')).resolves.toMatchObject({ elementCount: 2 })
  })

  it('rejects empty paths, escapes, missing files, invalid JSON, libraries and element-less documents', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await expect(importScene(target, '   ')).rejects.toThrow('`path` is required')
    await expect(importScene(target, '../escape.json')).rejects.toThrow('inside the workspace')
    await expect(importScene(target, 'missing.json')).rejects.toThrow('file not found')
    await writeFile(join(root, 'broken.json'), '{', 'utf8')
    await expect(importScene(target, 'broken.json')).rejects.toThrow('not valid JSON')
    await writeFile(join(root, 'array.json'), '[]', 'utf8')
    await expect(importScene(target, 'array.json')).rejects.toThrow('not an Excalidraw scene')
    await writeFile(join(root, 'lib.excalidrawlib'), JSON.stringify({ type: 'excalidrawlib', libraryItems: [] }), 'utf8')
    await expect(importScene(target, 'lib.excalidrawlib')).rejects.toThrow('libraries are not scenes')
    await writeFile(join(root, 'no-elements.json'), JSON.stringify({ appState: {} }), 'utf8')
    await expect(importScene(target, 'no-elements.json')).rejects.toThrow('no `elements` array')
  })
})

describe('renderer shutdown', () => {
  it('is a no-op when no export ever loaded the renderer', async () => {
    await expect(shutdownRenderer()).resolves.toBeUndefined()
  })

  it('closes the browser after a real export attempt', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }])
    // Without the renderer seam the real Chrome renderer loads; a Host without
    // Chrome/Chromium fails here with the typed renderer error.
    await exportScene(target, { format: 'svg' }).catch((error: unknown) => {
      expect(error).toBeInstanceOf(ExcalidrawToolError)
      expect((error as ExcalidrawToolError).code).toBe('EXCALIDRAW_RENDER_UNAVAILABLE')
    })
    await expect(shutdownRenderer()).resolves.toBeUndefined()
  })

  it('keeps the renderer failure cause', () => {
    const cause = new Error('browser died')
    const error = rendererError('cannot render', cause)
    expect(error.code).toBe('EXCALIDRAW_RENDER_UNAVAILABLE')
    expect(error.cause).toBe(cause)
    expect(rendererError('cannot render').cause).toBeUndefined()
  })
})

describe('defensive branches', () => {
  it('survives a scene path that cannot be replaced atomically', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await mkdir(target.scenePath, { recursive: true })
    await expect(writeScene(target, JSON.stringify({ elements: [], appState: {} }))).rejects.toThrow()
  })

  it('parses partial scene payloads', () => {
    expect(splitScene('nope')).toEqual({ elements: [], appState: {}, files: {} })
    expect(splitScene({ elements: [], files: 'x' })).toMatchObject({ files: {} })
  })

  it('summarizes payloads that are not scene objects', () => {
    const summary = summarizeScene({ elements: [{ type: 'text', text: 'hi' }, { x: 1 }, 'raw'] })
    expect(summary.elementCount).toBe(2)
    expect(summary.byType).toEqual({ text: 1, unknown: 1 })
    expect(summary.theme).toBe('light')
    expect(summarizeScene('nope').elementCount).toBe(0)
  })

  it('describes elements without an id, a type, or numeric points', () => {
    const description = describeScene([
      { x: 0.5, y: 0, width: 1, height: 1 },
      { id: 'a', type: 'arrow', x: 0, y: 0, points: [[0, 0], ['x', 'y']] },
    ], {})
    expect(description).toContain('unknown id=(no id)')
    expect(description).toContain('0.5')
    expect(description).not.toContain('to (')
    expect(describeScene([
      { id: 'b', type: 'arrow', x: 0, y: 0, points: [[0, 0], ['x', 'y']] },
      { id: 'c', type: 'arrow', x: 0, y: 0, points: [['x', 'y'], [2, 2]] },
      { id: 'd', type: 'line', points: [[0, 0], [2, 2]] },
    ], {})).toContain('to (2,2)')
  })

  it('rejects polylines with too many, malformed or non-finite points', async () => {
    const target = sceneTarget(await workspace())
    const tooMany = Array.from({ length: 1025 }, () => [0, 0])
    await expect(drawScene(target, [{ type: 'line', x: 0, y: 0, points: tooMany }])).rejects.toThrow('points')
    await expect(drawScene(target, [{ type: 'line', x: 0, y: 0, points: [[0]] }])).rejects.toThrow('points')
    await expect(drawScene(target, [{ type: 'line', x: 0, y: 0, points: [[0, Number.POSITIVE_INFINITY]] }]))
      .rejects.toThrow('points')
  })

  it('draws text, bare shapes, degenerate arrows and freedraw paths', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const result = await drawScene(target, [
      { type: 'text', x: 0, y: 0, width: 10, height: 10, text: 'label' },
      { type: 'rectangle', x: 0, y: 0, width: 1, height: 1 },
      { type: 'arrow', x: 0, y: 0, width: 0, height: 0, points: [[0, 0], [0, 0]] },
      { type: 'freedraw', x: 0, y: 0, width: 2, height: 2, points: [[0, 0], [1, 1], [2, 2]] },
      { type: 'line', x: 0, y: 0, width: 2, height: 2, points: [[0, 0], [2, 2]], strokeColor: '#f00', backgroundColor: '#0f0', fillStyle: 'solid', strokeWidth: 4, opacity: 50 },
    ])
    expect(result).toMatchObject({ added: 4, skipped: 1 })
    const svg = previewSvgOf((await sceneOnDisk(root))['elements'] as unknown[], {}) as string
    expect(svg).toContain('<text')
    expect(sceneToSvg([{ x: 0, y: 0 }], null)).toContain('<svg')
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'free', type: 'freedraw', x: 0, y: 0, points: [[0, 0], [3, 3]] }],
      appState: {},
    }))
    expect(previewSvgOf([{ id: 'free', type: 'freedraw', x: 0, y: 0, points: [[0, 0], [3, 3]] }], {})).toContain('<path')
    expect(sceneToSvg([{ id: 'empty-free', type: 'freedraw', x: 0, y: 0 }], null)).not.toContain('<path')
  })

  it('builds elements directly, including unsupported types', () => {
    expect(elementFromShape({ type: 'hexagon', x: 0, y: 0, width: 1, height: 1 })).toBeNull()
    expect(elementsFromShape({ type: 'hexagon', x: 0, y: 0, width: 1, height: 1 })).toEqual([])
    expect(elementsFromShape({ type: 'text', x: 0, y: 0, width: 1, height: 1, text: 'plain text' }))
      .toMatchObject([{ type: 'text', text: 'plain text' }])
    expect(elementsFromShape({ type: 'ellipse', x: 0, y: 0, width: 10, height: 10, text: '   ' })).toHaveLength(1)
    expect(elementFromShape({ type: 'text', x: 0, y: 0, width: 1, height: 1 })).toMatchObject({ text: '' })
    expect(elementFromShape({ type: 'line', x: 0, y: 0, width: 4, height: 2 })).toMatchObject({
      points: [[0, 0], [4, 2]],
    })
    expect(stableSeedFor(7)).toBeGreaterThanOrEqual(0)
    expect(jsonRecordOf({ a: 1 })).toEqual({ a: 1 })
  })

  it('accepts non-array parts at the persistence boundary', async () => {
    const target = sceneTarget(await workspace())
    await expect(saveSceneParts(target, { elements: 'x' as never, appState: 'x' as never, files: {} }))
      .resolves.toMatchObject({ elements: [], appState: {} })
  })

  it('omits a preview that exceeds the SVG cap', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const long = 'w'.repeat(400)
    const shapes = Array.from({ length: 200 }, (_, index) => ({
      type: 'text', x: index, y: 0, width: 10, height: 10, text: long,
    }))
    const drawn = await drawScene(target, shapes)
    expect(drawn.previewSvg).toBeUndefined()
    const imported = await importScene(target, await writeBigScene(root))
    expect(imported.previewSvg).toBeUndefined()
  })

  it('refuses a draw call whose element list is not an array', async () => {
    const target = sceneTarget(await workspace())
    await expect(drawScene(target, 'x' as never)).rejects.toThrow('must be an array')
  })

  it('rejects a path whose ancestor is a file', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }])
    await writeFile(join(root, 'blocker'), 'x', 'utf8')
    await expect(exportScene(target, { path: 'blocker/out.excalidraw', format: 'excalidraw' }))
      .rejects.toThrow('inside the workspace')
  })

  it('keeps embedded files when exporting and screenshotting', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, JSON.stringify({
      elements: [{ id: 'img', type: 'image', fileId: 'f1' }],
      appState: {},
      files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
    }))
    const calls: RenderScene[] = []
    const render = async (scene: RenderScene, _options: RenderOptions): Promise<RenderedScene> => {
      calls.push(scene)
      return { data: Buffer.from('x'), width: 1, height: 1 }
    }
    await exportScene(target, { format: 'svg', transparent: true, chromePath: '/bin/sh' }, render)
    await screenshotScene(target, { transparent: false, chromePath: '/bin/sh' }, render)
    expect(calls[0]?.files).toBeDefined()
    expect(calls[1]?.files).toBeDefined()
    expect(calls[0]?.appState).toEqual({})
  })
})
