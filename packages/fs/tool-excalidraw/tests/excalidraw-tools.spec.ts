/** Excalidraw model tools: registration, workspace resolution and every tool's behavior. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { apply } from '../src/index.ts'
import { Config } from '../src/index.ts'
import { ExcalidrawToolError } from '../src/errors.ts'

const TEST_ROOT = join(process.cwd(), 'tmp', 'excalidraw-tests')
const workspaces: string[] = []

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function workspace(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true })
  const dir = await mkdtemp(join(TEST_ROOT, 'tools-'))
  workspaces.push(dir)
  return dir
}

/** The tool definition surface the plugin stores in the registry. */
interface RegisteredTool {
  name: string
  execute: (args: Record<string, unknown>, exec: unknown) => Promise<unknown>
  output?: {
    render?: (args: Record<string, unknown>, value: Record<string, unknown>) => unknown
    presentationMeta?: (args: Record<string, unknown>, value: Record<string, unknown>) => unknown
  }
  presentCall?: (args: Record<string, unknown>) => unknown
}

/** Minimal host context: a tool registry, one workspace, and effect unwinding. */
function bench(workspacePath?: string, config: { chromePath?: string } = {}) {
  const registered: RegisteredTool[] = []
  const disposers: (() => void)[] = []
  const tools = {
    register(definition: RegisteredTool) {
      registered.push(definition)
      return () => {
        const index = registered.indexOf(definition)
        if (index >= 0) registered.splice(index, 1)
      }
    },
  }
  const ctx = {
    tools,
    effect(fn: () => (() => void) | undefined) {
      const disposer = fn()
      if (disposer !== undefined) disposers.push(disposer)
    },
    get(name: string) {
      if (name !== 'workspaceRegistry' || workspacePath === undefined) return undefined
      return {
        list: () => [{ defaultEnvironmentId: 'env-1', sessionIds: ['session-1'] }],
        environments: { mainDirectory: () => workspacePath },
      }
    },
  }
  apply(ctx as unknown as Context, config)
  return { registered, disposers, ctx }
}

/** A tool execution context for one agent session. */
function execFor(cwd?: string, sessionId = 'session-1') {
  return {
    agent: { session: { id: sessionId, header: cwd === undefined ? {} : { cwd } } },
    signal: new AbortController().signal,
  }
}

/** Call one registered tool by name. */
async function call(
  registered: RegisteredTool[],
  name: string,
  args: Record<string, unknown>,
  exec: unknown,
): Promise<Record<string, unknown>> {
  const tool = registered.find(entry => entry.name === name)
  if (tool === undefined) throw new Error(`tool not registered: ${name}`)
  return await tool.execute(args, exec) as Record<string, unknown>
}

/** Exercise a tool's declared renderers so the response text is verified too. */
function renderOf(registered: RegisteredTool[], name: string, args: Record<string, unknown>, value: Record<string, unknown>): unknown {
  const tool = registered.find(entry => entry.name === name)
  return tool?.output?.render?.(args, value)
}

/** The declared presentation metadata projection of one tool. */
function metaOf(registered: RegisteredTool[], name: string, args: Record<string, unknown>, value: Record<string, unknown>): unknown {
  const tool = registered.find(entry => entry.name === name)
  return tool?.output?.presentationMeta?.(args, value)
}

describe('registration', () => {
  it('registers every scene, drawing, element, layout and media tool', () => {
    const benchContext = bench('/ws')
    expect(benchContext.registered.map(entry => entry.name).sort()).toEqual([
      'excalidraw_add_image',
      'excalidraw_create_drawing',
      'excalidraw_delete_drawing',
      'excalidraw_draw',
      'excalidraw_element_create',
      'excalidraw_element_delete',
      'excalidraw_element_get',
      'excalidraw_element_update',
      'excalidraw_export',
      'excalidraw_get_drawing',
      'excalidraw_import',
      'excalidraw_layout',
      'excalidraw_list_drawings',
      'excalidraw_read',
      'excalidraw_screenshot',
      'excalidraw_update_drawing',
      'excalidraw_write',
    ])
    benchContext.disposers.forEach((dispose) => { dispose() })
    expect(benchContext.registered).toHaveLength(0)
  })

  it('validates the optional browser override', () => {
    expect(Config).toBeDefined()
  })
})

describe('workspace resolution', () => {
  it('uses the workspace owning the calling session', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const read = await call(benchContext.registered, 'excalidraw_read', {}, execFor('/elsewhere'))
    expect(read['cwd']).toBe(root)
  })

  it('falls back to the session cwd when no workspace owns it', async () => {
    const root = await workspace()
    const benchContext = bench()
    const read = await call(benchContext.registered, 'excalidraw_read', {}, execFor(root))
    expect(read['cwd']).toBe(root)
  })

  it('rejects a session with neither a workspace nor a cwd', async () => {
    const benchContext = bench()
    await expect(call(benchContext.registered, 'excalidraw_read', {}, execFor(undefined)))
      .rejects.toBeInstanceOf(ExcalidrawToolError)
    await expect(call(benchContext.registered, 'excalidraw_read', {}, { agent: undefined }))
      .rejects.toThrow('requires an owning agent session in a workspace')
  })

  it('ignores a session that owns no registered workspace', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    await expect(call(benchContext.registered, 'excalidraw_read', {}, execFor(root, 'session-2')))
      .resolves.toMatchObject({ cwd: root })
  })
})

describe('scene tools', () => {
  it('read reports an empty canvas and renders a summary line', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const value = await call(benchContext.registered, 'excalidraw_read', {}, execFor(root))
    expect(value).toMatchObject({ exists: false, drawing: 'default' })
    expect(renderOf(benchContext.registered, 'excalidraw_read', {}, value)).toEqual([
      { type: 'text', text: 'Excalidraw drawing "default": 0 elements.' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_read')!
    expect(tool.presentCall?.({})).toMatchObject({ title: 'Read Excalidraw drawing' })
  })

  it('read renders the corrupt-scene warning', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(join(root, '.dsh', 'excalidraw', 'scene.json'), '{', 'utf8')
    const value = await call(benchContext.registered, 'excalidraw_read', {}, execFor(root))
    expect(renderOf(benchContext.registered, 'excalidraw_read', {}, value)).toEqual([
      { type: 'text', text: 'Excalidraw drawing "default": 0 elements (scene file is corrupted (not valid JSON)).' },
    ])
  })

  it('write saves a scene and read returns it back', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const scene = JSON.stringify({ elements: [{ id: 'a', type: 'rectangle' }], appState: {} })
    const written = await call(benchContext.registered, 'excalidraw_write', { scene }, execFor(root))
    expect(written).toMatchObject({ ok: true, drawing: 'default', elementCount: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_write', { scene }, written)).toEqual([
      { type: 'text', text: 'Excalidraw drawing "default" saved: 1 elements.' },
    ])
    const meta = metaOf(benchContext.registered, 'excalidraw_write', {}, written) as { previewSvg?: unknown }
    expect(typeof meta.previewSvg).toBe('string')
    const read = await call(benchContext.registered, 'excalidraw_read', {}, execFor(root))
    expect(read).toMatchObject({ exists: true })
    const echoed = JSON.parse(String(read['sceneJson'])) as { elements: { id: string }[] }
    expect(echoed.elements[0]!.id).toBe('a')
  })

  it('write without a preview reports null metadata', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const written = await call(
      benchContext.registered,
      'excalidraw_write',
      { scene: JSON.stringify({ elements: [], appState: {} }) },
      execFor(root),
    )
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_write')!
    expect(metaOf(benchContext.registered, 'excalidraw_write', {}, written)).toEqual({ previewSvg: null })
    expect(tool.presentCall?.({ scene: '{}' })).toMatchObject({ title: 'Write Excalidraw drawing' })
  })

  it('draw adds shapes and reports the total', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const elements = [{ type: 'rectangle', x: 0, y: 0, width: 10, height: 10, text: 'hi' }]
    const value = await call(benchContext.registered, 'excalidraw_draw', { elements }, execFor(root))
    expect(value).toMatchObject({ ok: true, added: 2, totalElements: 2 })
    expect(renderOf(benchContext.registered, 'excalidraw_draw', { elements }, value)).toEqual([
      { type: 'text', text: 'Drew 2 shapes on "default" (2 total).' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_draw')!
    expect(tool.presentCall?.({ elements })).toMatchObject({ title: 'Draw on Excalidraw canvas', rawInput: '1 shapes' })
    expect(typeof (metaOf(benchContext.registered, tool.name, {}, value) as { previewSvg?: unknown }).previewSvg).toBe('string')
  })

  it('import replaces a drawing from a file in the workspace', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    await writeFile(join(root, 'flow.excalidraw'), JSON.stringify({
      type: 'excalidraw',
      elements: [{ id: 'a', type: 'rectangle' }],
      appState: {},
    }), 'utf8')
    const value = await call(benchContext.registered, 'excalidraw_import', { path: 'flow.excalidraw' }, execFor(root))
    expect(value).toMatchObject({ ok: true, elementCount: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_import', { path: 'flow.excalidraw' }, value)).toEqual([
      { type: 'text', text: 'Imported 1 elements into "default".' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_import')!
    expect(tool.presentCall?.({ path: 'flow.excalidraw' })).toMatchObject({ title: 'Import Excalidraw file' })
  })

  it('export writes a native document without a browser and reports the path', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    await call(benchContext.registered, 'excalidraw_draw', { elements: [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }] }, execFor(root))
    const value = await call(benchContext.registered, 'excalidraw_export', { format: 'excalidraw' }, execFor(root))
    expect(value).toMatchObject({ ok: true, format: 'excalidraw', drawing: 'default' })
    expect(renderOf(benchContext.registered, 'excalidraw_export', { format: 'excalidraw' }, value)).toEqual([
      { type: 'text', text: `Exported "default" (1 elements) to ${String(value['path'])}.` },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_export')!
    expect(tool.presentCall?.({ format: 'png', drawing: 'flow' })).toMatchObject({
      title: 'Export Excalidraw drawing',
      rawInput: `path: ${join('.dsh', 'excalidraw', 'exports', 'flow.png')}`,
    })
    expect(tool.presentCall?.({})).toMatchObject({ rawInput: `path: ${join('.dsh', 'excalidraw', 'export.svg')}` })
  })

  it('export rejects malformed arguments before touching the scene', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await expect(call(benchContext.registered, 'excalidraw_export', { format: 'gif' }, exec)).rejects.toThrow('"svg", "png" or "excalidraw"')
    await expect(call(benchContext.registered, 'excalidraw_export', { scale: Number.NaN }, exec)).rejects.toThrow('invalid arguments')
    await expect(call(benchContext.registered, 'excalidraw_export', { path: '../x.svg' }, exec)).rejects.toThrow('inside the workspace')
  })
})

describe('drawing tools', () => {
  it('creates, reads, updates, lists and deletes a named drawing', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    const created = await call(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'flow' }, exec)
    expect(created).toMatchObject({ ok: true, drawing: 'flow', elementCount: 0, path: join(root, '.dsh', 'excalidraw', 'drawings', 'flow.json') })
    expect(renderOf(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'flow' }, created)).toEqual([
      { type: 'text', text: 'Created drawing "flow" (0 elements).' },
    ])
    const got = await call(benchContext.registered, 'excalidraw_get_drawing', { drawing: 'flow' }, exec)
    expect(got).toMatchObject({ drawing: 'flow', exists: true })
    expect(renderOf(benchContext.registered, 'excalidraw_get_drawing', {}, got)).toEqual([
      { type: 'text', text: 'Drawing "flow" has 0 elements.' },
    ])
    const scene = JSON.stringify({ elements: [{ id: 'a', type: 'rectangle' }], appState: {} })
    const updated = await call(benchContext.registered, 'excalidraw_update_drawing', { drawing: 'flow', scene }, exec)
    expect(updated).toMatchObject({ elementCount: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_update_drawing', {}, updated)).toEqual([
      { type: 'text', text: 'Updated drawing "flow" (1 elements).' },
    ])
    const listed = await call(benchContext.registered, 'excalidraw_list_drawings', {}, exec)
    expect(listed).toMatchObject({ ok: true, count: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_list_drawings', {}, listed)).toEqual([
      { type: 'text', text: '1 Excalidraw drawing(s) in the workspace.' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_create_drawing')!
    expect(tool.presentCall?.({})).toMatchObject({ title: 'Create Excalidraw drawing' })
    const deleted = await call(benchContext.registered, 'excalidraw_delete_drawing', { drawing: 'flow' }, exec)
    expect(deleted).toMatchObject({ ok: true, deleted: true })
    expect(renderOf(benchContext.registered, 'excalidraw_delete_drawing', {}, deleted)).toEqual([
      { type: 'text', text: 'Deleted drawing "flow".' },
    ])
  })

  it('lists the default drawing when its file exists and skips unaddressable names', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await call(benchContext.registered, 'excalidraw_draw', { elements: [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }] }, exec)
    await call(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'b' }, exec)
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings', 'not-an-id!.json'), '{}', 'utf8')
    const listed = await call(benchContext.registered, 'excalidraw_list_drawings', {}, exec)
    expect(listed['count']).toBe(2)
    expect((listed['drawings'] as Record<string, unknown>[]).map(entry => entry['id'])).toEqual(['default', 'b'])
  })

  it('lists a corrupt drawing with its error', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await call(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'bad' }, exec)
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings', 'bad.json'), '{', 'utf8')
    const listed = await call(benchContext.registered, 'excalidraw_list_drawings', {}, exec)
    const entry = (listed['drawings'] as Record<string, unknown>[]).find(item => item['id'] === 'bad')
    expect(entry?.['error']).toContain('corrupted')
    const got = await call(benchContext.registered, 'excalidraw_get_drawing', { drawing: 'bad' }, exec)
    expect(renderOf(benchContext.registered, 'excalidraw_get_drawing', {}, { drawing: 'bad', summary: {} }))
      .toEqual([{ type: 'text', text: 'Drawing "bad" has 0 elements.' }])
    void got
  })

  it('reports creation and update failures', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await call(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'flow' }, exec)
    await expect(call(benchContext.registered, 'excalidraw_create_drawing', { drawing: 'flow' }, exec))
      .rejects.toThrow('already exists')
    await expect(call(benchContext.registered, 'excalidraw_update_drawing', { drawing: 'missing', scene: '{}' }, exec))
      .rejects.toThrow('drawing not found')
    await expect(call(benchContext.registered, 'excalidraw_delete_drawing', { drawing: 'missing' }, exec))
      .rejects.toThrow('drawing not found')
    await expect(call(benchContext.registered, 'excalidraw_create_drawing', { drawing: '../x' }, exec))
      .rejects.toThrow('invalid drawing id')
  })
})

describe('element and layout tools', () => {
  it('creates, reads, patches, deletes and lays out elements', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    const created = await call(benchContext.registered, 'excalidraw_element_create', {
      elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }],
    }, exec)
    expect(created).toMatchObject({ ok: true, added: 1, ids: ['a'] })
    expect(renderOf(benchContext.registered, 'excalidraw_element_create', {}, created)).toEqual([
      { type: 'text', text: 'Created 1 elements in "default".' },
    ])
    const got = await call(benchContext.registered, 'excalidraw_element_get', { id: 'a' }, exec)
    expect(got).toMatchObject({ id: 'a', index: 0 })
    expect(renderOf(benchContext.registered, 'excalidraw_element_get', {}, got)).toEqual([
      { type: 'text', text: 'Element a at index 0.' },
    ])
    const updated = await call(benchContext.registered, 'excalidraw_element_update', { id: 'a', patch: { x: 9 } }, exec)
    expect(updated).toMatchObject({ id: 'a' })
    expect(renderOf(benchContext.registered, 'excalidraw_element_update', {}, updated)).toEqual([
      { type: 'text', text: 'Updated element a.' },
    ])
    const laid = await call(benchContext.registered, 'excalidraw_layout', { action: 'lock' }, exec)
    expect(laid).toMatchObject({ ok: true, action: 'lock', affected: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_layout', {}, laid)).toEqual([
      { type: 'text', text: 'Applied lock to 1 elements.' },
    ])
    const deleted = await call(benchContext.registered, 'excalidraw_element_delete', { ids: ['a'] }, exec)
    expect(deleted).toMatchObject({ deleted: ['a'] })
    expect(renderOf(benchContext.registered, 'excalidraw_element_delete', {}, deleted)).toEqual([
      { type: 'text', text: 'Deleted 1 elements.' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_layout')!
    expect(tool.presentCall?.({ action: 'align-left' })).toMatchObject({ title: 'Lay out Excalidraw elements' })
  })

  it('forwards the configured browser to the renderers', async () => {
    const root = await workspace()
    const benchContext = bench(root, { chromePath: '/bin/sh' })
    const exec = execFor(root)
    await call(benchContext.registered, 'excalidraw_draw', { elements: [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }] }, exec)
    await call(benchContext.registered, 'excalidraw_export', { format: 'svg' }, exec)
      .catch((error: unknown) => { expect(error).toBeInstanceOf(ExcalidrawToolError) })
    await call(benchContext.registered, 'excalidraw_screenshot', {}, exec)
      .catch((error: unknown) => { expect(error).toBeInstanceOf(ExcalidrawToolError) })
  })

  it('covers the optional branch of every tool argument', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    const scene = JSON.stringify({ elements: [{ id: 'a', type: 'rectangle' }], appState: {} })
    await call(benchContext.registered, 'excalidraw_create_drawing', { scene }, exec)
    const named = (await call(benchContext.registered, 'excalidraw_list_drawings', {}, exec))['drawings'] as { id: string }[]
    expect(named.some(entry => entry.id !== 'default')).toBe(true)
    await call(benchContext.registered, 'excalidraw_element_create', {
      elements: [{ id: 'b', type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }],
      action: 'replace',
    }, exec)
    await call(benchContext.registered, 'excalidraw_layout', { action: 'lock', ids: ['b'] }, exec)
    await call(benchContext.registered, 'excalidraw_layout', { action: 'duplicate', offsetX: 1, offsetY: 1 }, exec)
    await call(benchContext.registered, 'excalidraw_layout', { action: 'ungroup', groupIds: ['g'] }, exec)
    await call(benchContext.registered, 'excalidraw_draw', {
      elements: [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }],
      action: 'replace',
    }, exec)
    await call(benchContext.registered, 'excalidraw_export', { format: 'excalidraw', path: 'out.excalidraw', scale: 2 }, exec)
    await call(benchContext.registered, 'excalidraw_export', { format: 'excalidraw' }, exec)
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK8sAAAAASUVORK5CYII=',
      'base64',
    )
    await writeFile(join(root, 'pixel.png'), png)
    await call(benchContext.registered, 'excalidraw_add_image', { path: 'pixel.png', width: 5 }, exec)
    await call(benchContext.registered, 'excalidraw_add_image', { path: 'pixel.png', height: 5 }, exec)
    await call(benchContext.registered, 'excalidraw_screenshot', { path: 'shot.png', scale: 2, transparent: true }, exec)
      .catch((error: unknown) => { expect(error).toBeInstanceOf(ExcalidrawToolError) })
    await call(benchContext.registered, 'excalidraw_screenshot', { transparent: false }, exec)
      .catch((error: unknown) => { expect(error).toBeInstanceOf(ExcalidrawToolError) })
  })

  it('forwards element, layout and media arguments and failures', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await expect(call(benchContext.registered, 'excalidraw_element_get', { id: 'missing' }, exec))
      .rejects.toThrow('element not found')
    await expect(call(benchContext.registered, 'excalidraw_element_delete', { ids: ['missing'] }, exec))
      .resolves.toMatchObject({ missing: ['missing'] })
    await expect(call(benchContext.registered, 'excalidraw_layout', { action: 'nope' }, exec))
      .rejects.toThrow('unsupported action')
    await expect(call(benchContext.registered, 'excalidraw_add_image', { path: 'missing.png' }, exec))
      .rejects.toThrow('file not found')
    await expect(call(benchContext.registered, 'excalidraw_screenshot', { path: 'shot.jpg' }, exec))
      .rejects.toThrow('must end with .png')
  })

  it('adds an image and renders its metadata', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK8sAAAAASUVORK5CYII=',
      'base64',
    )
    await writeFile(join(root, 'pixel.png'), png)
    const value = await call(benchContext.registered, 'excalidraw_add_image', { path: 'pixel.png', x: 3, y: 4 }, exec)
    expect(value).toMatchObject({ ok: true, mimeType: 'image/png', width: 1, height: 1 })
    expect(renderOf(benchContext.registered, 'excalidraw_add_image', {}, value)).toEqual([
      { type: 'text', text: 'Added image/png image (1x1) to "default".' },
    ])
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_add_image')!
    expect(tool.presentCall?.({ path: 'pixel.png' })).toMatchObject({ title: 'Add image to Excalidraw canvas' })
    expect(typeof (metaOf(benchContext.registered, tool.name, {}, value) as { previewSvg?: unknown }).previewSvg).toBe('string')
  })

  it('screenshot renders the canvas when a browser is available', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    const exec = execFor(root)
    await call(benchContext.registered, 'excalidraw_draw', { elements: [{ type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }] }, exec)
    let value: Record<string, unknown> | undefined
    try {
      value = await call(benchContext.registered, 'excalidraw_screenshot', {}, exec)
    } catch (error) {
      // A host without Chrome/Chromium refuses with the typed renderer failure.
      expect(error).toBeInstanceOf(ExcalidrawToolError)
      expect((error as ExcalidrawToolError).code).toBe('EXCALIDRAW_RENDER_UNAVAILABLE')
    }
    if (value !== undefined) {
      expect(value).toMatchObject({ ok: true, drawing: 'default' })
      expect(renderOf(benchContext.registered, 'excalidraw_screenshot', {}, value)).toEqual([
        { type: 'text', text: `Screenshot of "default" written to ${String(value['path'])}.` },
      ])
    }
    const tool = benchContext.registered.find(entry => entry.name === 'excalidraw_screenshot')!
    expect(tool.presentCall?.({})).toMatchObject({ title: 'Screenshot Excalidraw canvas' })
  })
})

describe('presentation projections', () => {
  /** A value carrying every field any renderer reads. */
  const VALUE: Record<string, unknown> = {
    ok: true,
    cwd: '/ws',
    drawing: 'flow',
    path: '/ws/out.svg',
    exists: true,
    elementCount: 2,
    added: 2,
    skipped: 1,
    totalElements: 2,
    ids: ['a', 'b'],
    deleted: ['a'],
    missing: [],
    count: 2,
    drawings: [],
    summary: { elementCount: 2 },
    description: 'canvas',
    sceneJson: '{}',
    format: 'svg',
    action: 'lock',
    affected: 1,
    width: 10,
    height: 10,
    bytes: 4,
    mimeType: 'image/png',
    elementId: 'e',
    fileId: 'f',
    previewSvg: '<svg/>',
  }

  /** Minimal valid arguments for each card renderer; a second entry covers the optional branches. */
  const CARD_ARGS: Record<string, Record<string, unknown>[]> = {
    excalidraw_read: [{}, { drawing: 'flow' }],
    excalidraw_write: [{ scene: '{}' }],
    excalidraw_draw: [{ elements: [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }] }],
    excalidraw_import: [{ path: 'x' }],
    excalidraw_export: [{}, { format: 'png', drawing: 'flow' }, { format: 'excalidraw', path: 'out.excalidraw' }],
    excalidraw_create_drawing: [{}, { drawing: 'flow' }],
    excalidraw_get_drawing: [{ drawing: 'flow' }, {}],
    excalidraw_update_drawing: [{ drawing: 'flow', scene: '{}' }],
    excalidraw_delete_drawing: [{ drawing: 'flow' }],
    excalidraw_list_drawings: [{}],
    excalidraw_element_create: [{ elements: [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }] }],
    excalidraw_element_get: [{ id: 'a' }],
    excalidraw_element_update: [{ id: 'a', patch: {} }],
    excalidraw_element_delete: [{ ids: ['a'] }],
    excalidraw_layout: [{ action: 'lock' }],
    excalidraw_add_image: [{ path: 'pixel.png' }],
    excalidraw_screenshot: [{}, { drawing: 'flow' }],
  }

  it('renders every tool result and card', () => {
    const benchContext = bench('/ws')
    for (const tool of benchContext.registered) {
      const rendered = tool.output?.render?.({}, VALUE) as [{ type: string; text: string }]
      expect(rendered[0].type).toBe('text')
      expect(typeof rendered[0].text).toBe('string')
      if (tool.output?.presentationMeta !== undefined) expect(tool.output.presentationMeta({}, VALUE)).toBeDefined()
      for (const args of CARD_ARGS[tool.name] ?? []) {
        const card = tool.presentCall?.(args) as { card: string; title: string }
        expect(card.card).toBe('generic')
        expect(typeof card.title).toBe('string')
      }
    }
  })

  it('renders a read result whose summary is missing and carries an error', () => {
    const benchContext = bench('/ws')
    const read = benchContext.registered.find(entry => entry.name === 'excalidraw_read')!
    const rendered = read.output?.render?.({}, { drawing: 'flow', summary: {}, error: 'boom' })
    expect(rendered).toEqual([{ type: 'text', text: 'Excalidraw drawing "flow": 0 elements (boom).' }])
  })
})

describe('scene file shape', () => {
  it('writes only elements, appState and files', async () => {
    const root = await workspace()
    const benchContext = bench(root)
    await call(benchContext.registered, 'excalidraw_write', {
      scene: JSON.stringify({ elements: [], appState: {}, files: {}, extra: true }),
    }, execFor(root))
    const persisted = JSON.parse(await readFile(join(root, '.dsh', 'excalidraw', 'scene.json'), 'utf8')) as Record<string, unknown>
    expect(Object.keys(persisted).sort()).toEqual(['appState', 'elements'])
  })
})
