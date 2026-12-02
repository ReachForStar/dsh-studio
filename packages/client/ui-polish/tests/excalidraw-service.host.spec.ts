/** Excalidraw host service: route dispatch, cwd resolution, scene persistence. */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { handleExcalidrawRequest } from '../src/excalidraw-service.ts'
import { sanitizeScene, SCENE_RELATIVE } from '@reachforstar/dsh-tool-excalidraw/internal'
import { workspaceCwdResolver } from '../src/git-service.ts'

/** Resolver used by every test: only the temp workspace is known. */
function resolverFor(workspace: string) {
  return workspaceCwdResolver([workspace], 'D:/fallback')
}

/** In-memory response double capturing status and raw body text. */
function responseDouble() {
  let statusCode = 0
  let body = ''
  return {
    res: {
      writeHead(status: number) { statusCode = status },
      end(payload: string) { body = payload },
    },
    get status(): number { return statusCode },
    get body(): string { return body },
    get json(): Record<string, unknown> { return JSON.parse(body) as Record<string, unknown> },
  }
}

/** Minimal request double: URL + method + optional JSON body. */
function requestDouble(path: string, method: string, body?: unknown) {
  return {
    url: path,
    method,
    on(event: 'data' | 'end' | 'error', fn: (chunk?: Buffer) => void) {
      if (event === 'data' && body !== undefined) fn(Buffer.from(JSON.stringify(body)))
      if (event === 'end') fn()
    },
  }
}

describe('excalidraw host service', () => {
  it('rejects the removed /excalidraw/ route with 404', async () => {
    const double = responseDouble()
    await handleExcalidrawRequest(resolverFor('D:/ws'), requestDouble('/excalidraw/', 'GET') as never, double.res as never)
    expect(double.status).toBe(404)
    expect(double.json.error).toContain('unknown route')
  })

  it('rejects unknown routes with 404', async () => {
    const double = responseDouble()
    await handleExcalidrawRequest(resolverFor('D:/ws'), requestDouble('/excalidraw/nope', 'GET') as never, double.res as never)
    expect(double.status).toBe(404)
    expect(double.json.error).toContain('unknown route')
  })

  it('returns 404 for a missing scene, then 200 after a write', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const resolve = resolverFor(workspace)
      const missing = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/current', 'POST', { cwd: workspace }) as never, missing.res as never)
      expect(missing.status).toBe(404)

      const written = responseDouble()
      const scene = { elements: [{ id: 'a', type: 'rectangle' }], appState: { theme: 'dark' } }
      await handleExcalidrawRequest(resolve, requestDouble('/scene/write', 'POST', { cwd: workspace, scene: JSON.stringify(scene) }) as never, written.res as never)
      expect(written.status).toBe(200)
      expect(written.json).toEqual({ ok: true })

      const read = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/current', 'POST', { cwd: workspace }) as never, read.res as never)
      expect(read.status).toBe(200)
      // The scene is repaired on read (sanitizeScene fills render-critical
      // defaults), so only the user-supplied fields are asserted here; seed is
      // generated deterministically from the element id.
      const elem = (read.json as { elements: Record<string, unknown>[] }).elements[0]
      expect(elem).toMatchObject({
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
      expect(typeof elem?.['seed']).toBe('number')
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('rejects a cwd outside the known workspaces', async () => {
    const double = responseDouble()
    await handleExcalidrawRequest(
      resolverFor('D:/ws'),
      requestDouble('/scene/current', 'POST', { cwd: 'D:/evil' }) as never,
      double.res as never,
    )
    expect(double.status).toBe(400)
    expect(double.json.error).toContain('not a known workspace')
  })

  it('rejects a non-string or invalid scene payload', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const resolve = resolverFor(workspace)
      const badType = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/write', 'POST', { cwd: workspace, scene: 42 }) as never, badType.res as never)
      expect(badType.status).toBe(400)

      const badJson = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/write', 'POST', { cwd: workspace, scene: '{oops' }) as never, badJson.res as never)
      expect(badJson.status).toBe(400)
      expect(badJson.json.error).toContain('not valid JSON')
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('lists the drawings of the workspace after the model creates one', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const resolve = resolverFor(workspace)
      const created = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/list', 'POST', { cwd: workspace }) as never, created.res as never)
      expect(created.json).toEqual({ default: false, drawings: [] })

      await handleExcalidrawRequest(resolve, requestDouble('/scene/write', 'POST', {
        cwd: workspace,
        drawing: 'flow',
        scene: JSON.stringify({ elements: [{ id: 'a', type: 'rectangle' }], appState: {} }),
      }) as never, responseDouble().res as never)
      const listed = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/list', 'POST', { cwd: workspace }) as never, listed.res as never)
      expect(listed.json).toEqual({ default: false, drawings: [{ id: 'flow', elementCount: 1 }] })
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('reads and writes a named drawing, keeping embedded image files', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const resolve = resolverFor(workspace)
      const scene = {
        elements: [{ id: 'img', type: 'image', fileId: 'f1', status: 'saved' }],
        appState: {},
        files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
      }
      await handleExcalidrawRequest(resolve, requestDouble('/scene/write', 'POST', {
        cwd: workspace, drawing: 'flow', scene: JSON.stringify(scene),
      }) as never, responseDouble().res as never)
      const read = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/current', 'POST', { cwd: workspace, drawing: 'flow' }) as never, read.res as never)
      expect(read.status).toBe(200)
      expect((read.json as { files: Record<string, unknown> }).files['f1']).toBeDefined()
      expect(await readFile(join(workspace, '.dsh', 'excalidraw', 'drawings', 'flow.json'), 'utf8')).toContain('dataURL')
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('rejects a drawing id that could not address a file, and a missing cwd on the list route', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const resolve = resolverFor(workspace)
      for (const route of ['/scene/current', '/scene/write']) {
        const bad = responseDouble()
        const body = route === '/scene/write'
          ? { cwd: workspace, drawing: '../escape', scene: '{}' }
          : { cwd: workspace, drawing: '../escape' }
        await handleExcalidrawRequest(resolve, requestDouble(route, 'POST', body) as never, bad.res as never)
        expect(bad.status).toBe(400)
        expect(bad.json.error).toContain('invalid drawing id')
      }
      const noCwd = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/list', 'POST', {}) as never, noCwd.res as never)
      expect(noCwd.status).toBe(400)
      const unknown = responseDouble()
      await handleExcalidrawRequest(resolve, requestDouble('/scene/list', 'POST', { cwd: 'D:/evil' }) as never, unknown.res as never)
      expect(unknown.status).toBe(400)
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('reports a corrupted scene file with 500', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const scenePath = join(workspace, SCENE_RELATIVE)
      await mkdir(join(scenePath, '..'), { recursive: true })
      await writeFile(scenePath, '{not json', 'utf8')
      const double = responseDouble()
      await handleExcalidrawRequest(resolverFor(workspace), requestDouble('/scene/current', 'POST', { cwd: workspace }) as never, double.res as never)
      expect(double.status).toBe(500)
      expect(double.json.error).toContain('corrupted')
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('persists the scene to <workspace>/.dsh/excalidraw/scene.json', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'dsh-excalidraw-test-'))
    try {
      const double = responseDouble()
      const scene = { elements: [], appState: {} }
      await handleExcalidrawRequest(resolverFor(workspace), requestDouble('/scene/write', 'POST', { cwd: workspace, scene: JSON.stringify(scene) }) as never, double.res as never)
      const onDisk = JSON.parse(await readFile(join(workspace, SCENE_RELATIVE), 'utf8')) as unknown
      expect(onDisk).toEqual(scene)
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })

  it('requires a cwd field on scene routes', async () => {
    const double = responseDouble()
    await handleExcalidrawRequest(resolverFor('D:/ws'), requestDouble('/scene/current', 'POST', {}) as never, double.res as never)
    expect(double.status).toBe(400)
    expect(double.json.error).toContain('cwd required')
  })

  it('requires a cwd field on the write route and treats an empty body as absent', async () => {
    const emptyCwd = responseDouble()
    await handleExcalidrawRequest(resolverFor('D:/ws'), requestDouble('/scene/write', 'POST', { cwd: '' }) as never, emptyCwd.res as never)
    expect(emptyCwd.status).toBe(400)
    expect(emptyCwd.json.error).toContain('cwd required')

    const noBody = responseDouble()
    await handleExcalidrawRequest(resolverFor('D:/ws'), requestDouble('/scene/write', 'POST') as never, noBody.res as never)
    expect(noBody.status).toBe(400)
    expect(noBody.json.error).toContain('cwd required')
  })

  it('rejects a write outside the known workspaces', async () => {
    const double = responseDouble()
    await handleExcalidrawRequest(
      resolverFor('D:/ws'),
      requestDouble('/scene/write', 'POST', { cwd: 'D:/evil', scene: '{}' }) as never,
      double.res as never,
    )
    expect(double.status).toBe(400)
    expect(double.json.error).toContain('not a known workspace')
  })

  it('reports a body that is not valid JSON', async () => {
    const double = responseDouble()
    const broken = {
      url: '/scene/current',
      method: 'POST',
      on(event: 'data' | 'end' | 'error', fn: (chunk?: Buffer) => void) {
        if (event === 'data') fn(Buffer.from('{oops'))
        if (event === 'end') fn()
      },
    }
    await handleExcalidrawRequest(resolverFor('D:/ws'), broken as never, double.res as never)
    expect(double.status).toBe(500)
    expect(double.json.error).toContain('JSON')
  })

  it('reports a resolver failure, including a non-Error throw', async () => {
    const failed = responseDouble()
    await handleExcalidrawRequest(
      () => { throw new Error('registry offline') },
      requestDouble('/scene/current', 'POST', { cwd: 'D:/ws' }) as never,
      failed.res as never,
    )
    expect(failed.status).toBe(500)
    expect(failed.json.error).toBe('registry offline')

    const rejected = responseDouble()
    await handleExcalidrawRequest(
      () => { throw 'no workspace' },
      requestDouble('/scene/current', 'POST', { cwd: 'D:/ws' }) as never,
      rejected.res as never,
    )
    expect(rejected.status).toBe(500)
    expect(rejected.json.error).toBe('no workspace')
  })

  it('defaults a request without url or method to GET /', async () => {
    const double = responseDouble()
    const bare = { on() {} }
    await handleExcalidrawRequest(resolverFor('D:/ws'), bare as never, double.res as never)
    expect(double.status).toBe(404)
    expect(double.json.error).toBe('excalidraw: unknown route GET /')
  })

  describe('sanitizeScene', () => {
    it('repairs a malformed element that would crash the canvas on click', () => {
      const raw = {
        elements: [{ id: 'zone_1', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, version: null }],
        appState: {},
      }
      const out = sanitizeScene(raw) as { elements: Record<string, unknown>[] }
      const el = out.elements[0]
      expect(el).toMatchObject({
        id: 'zone_1', type: 'rectangle', version: 1, angle: 0, isDeleted: false, roundness: null,
      })
      expect(typeof el?.['seed']).toBe('number')
    })

    it('drops a pending or file-less image element', () => {
      const raw = {
        elements: [
          { id: 'img1', type: 'image', status: 'pending', fileId: '' },
          { id: 'img2', type: 'image', status: 'resolved', fileId: 'abc123' },
        ],
      }
      const out = sanitizeScene(raw) as { elements: { id: string }[] }
      expect(out.elements.map(e => e.id)).toEqual(['img2'])
    })

    it('leaves a well-formed element untouched', () => {
      const raw = {
        elements: [{ id: 'ok', type: 'rectangle', seed: 123, version: 4, angle: 0, isDeleted: false, roundness: { type: 3 } }],
      }
      const out = sanitizeScene(raw) as { elements: Record<string, unknown>[] }
      expect(out.elements[0]).toEqual(raw.elements[0])
    })
  })
})
