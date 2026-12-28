/** Excalidraw official renderer: browser discovery, bridge server, timeouts, lifecycle and real output. */
import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  BUNDLE_DIRECTORY,
  chromeCandidates,
  closeRenderer,
  launchArgs,
  findChrome,
  renderScene,
  startAssetServer,
  withTimeout,
} from '../src/render.ts'
import { ExcalidrawToolError } from '../src/errors.ts'
import { drawScene, exportScene, sceneTarget, screenshotScene } from '../src/scene.ts'

const TEST_ROOT = join(process.cwd(), 'tmp', 'excalidraw-tests')
const workspaces: string[] = []

/** Whether this host has a Chrome/Chromium the renderer can drive. */
async function browserAvailable(): Promise<boolean> {
  try {
    await findChrome()
    return true
  } catch {
    return false
  }
}

const hasBrowser = await browserAvailable()

beforeAll(() => {
  if (!hasBrowser) {
    throw new Error(
      'the Excalidraw renderer tests need Chrome/Chromium: install Google Chrome '
      + 'or set the plugin `chromePath` to a browser executable',
    )
  }
})

afterAll(async () => {
  await closeRenderer()
  await Promise.all(workspaces.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function workspace(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true })
  const dir = await mkdtemp(join(TEST_ROOT, 'chrome-'))
  workspaces.push(dir)
  return dir
}

describe('browser discovery', () => {
  it('adds the sandbox flag only for root', () => {
    expect(launchArgs(0)).toEqual(['--disable-dev-shm-usage', '--no-sandbox'])
    expect(launchArgs(1000)).toEqual(['--disable-dev-shm-usage'])
    expect(launchArgs(undefined)).toEqual(['--disable-dev-shm-usage'])
  })

  it('lists platform-specific candidate locations', () => {
    expect(chromeCandidates({}, 'darwin')).toContain('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    expect(chromeCandidates({}, 'linux')).toEqual(expect.arrayContaining(['/usr/bin/google-chrome', '/usr/bin/chromium']))
    expect(chromeCandidates({}, 'win32')).toEqual([])
    expect(chromeCandidates(
      { PROGRAMFILES: 'D:/Program Files', 'PROGRAMFILES(X86)': 'D:/Program Files (x86)' },
      'win32',
    )).toEqual(expect.arrayContaining([
      join('D:/Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join('D:/Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ]))
  })

  it('accepts an executable override and rejects a missing or non-executable one', async () => {
    await expect(findChrome(process.execPath)).resolves.toBe(process.execPath)
    await expect(findChrome('/definitely/not/a/browser')).rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
    const packageJson = join(process.cwd(), 'package.json')
    await expect(findChrome(packageJson)).rejects.toThrow('not an executable')
  })

  it('reports a missing browser when no candidate is executable', async () => {
    // Candidates exist on this platform but none is executable: the scan misses and reports.
    await expect(findChrome(undefined, { PROGRAMFILES: '/no-such-root' }, 'win32'))
      .rejects.toThrow('needs a local Chrome/Chromium')
    await expect(findChrome(undefined, {}, 'win32')).rejects.toThrow('needs a local Chrome/Chromium')
  })

  it('detects the host browser', async () => {
    await access(await findChrome())
  })

  it('reports the export bundle directory', () => {
    expect(BUNDLE_DIRECTORY).toContain('node_modules')
  })
})

describe('bridge server', () => {
  it('serves the bridge page and the export bundle', async () => {
    const assets = await startAssetServer()
    try {
      const page = await fetch(assets.url)
      expect(page.status).toBe(200)
      expect(await page.text()).toContain('<script type="module">')
      const bundle = await fetch(`${assets.url}utils.js`)
      expect(bundle.status).toBe(200)
      expect(bundle.headers.get('content-type')).toBe('text/javascript')
      expect(Number(bundle.headers.get('content-length'))).toBeGreaterThan(0)
      expect((await bundle.arrayBuffer()).byteLength).toBeGreaterThan(0)
    } finally {
      await assets.close()
    }
  })

  it('answers 500 with a non-Error reason and closes a server twice', async () => {
    const assets = await startAssetServer({
      resolveBundle: () => {
        throw 'bundle unavailable'
      },
    })
    try {
      const response = await fetch(`${assets.url}utils.js`)
      expect(response.status).toBe(500)
      expect(await response.text()).toBe('bundle unavailable')
    } finally {
      await assets.close()
    }
    // The server is already closed: the second close reports the shutdown failure.
    await expect(assets.close()).rejects.toMatchObject({ code: 'ERR_SERVER_NOT_RUNNING' })
  })

  it('answers 500 when the bundle cannot be resolved, and retries the read each request', async () => {
    const assets = await startAssetServer({
      resolveBundle: () => {
        throw new Error('export bundle missing')
      },
    })
    try {
      const response = await fetch(`${assets.url}utils.js`)
      expect(response.status).toBe(500)
      expect(await response.text()).toContain('export bundle missing')
    } finally {
      await assets.close()
    }

    // A directory resolves but cannot be read: the failure must not poison the bundle cache.
    const unreadableDirectory = await mkdtemp(join(TEST_ROOT, 'unreadable-'))
    const unreadable = await startAssetServer({ resolveBundle: () => unreadableDirectory })
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await fetch(`${unreadable.url}utils.js`)
        expect(response.status).toBe(500)
        expect(await response.text()).toContain('EISDIR')
      }
    } finally {
      await unreadable.close()
    }
  })
})

describe('timeouts', () => {
  it('resolves a settled operation and forwards its rejection kinds', async () => {
    await expect(withTimeout(Promise.resolve(1), 50, 'fast work')).resolves.toBe(1)
    await expect(withTimeout(Promise.reject(new Error('boom')), 50, 'failing work')).rejects.toThrow('boom')
    // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- the renderer must tolerate non-Error rejections
    await expect(withTimeout(Promise.reject('raw string'), 50, 'failing work')).rejects.toBeInstanceOf(ExcalidrawToolError)
  })

  it('fails a stuck operation with a renderer error', async () => {
    const stuck = new Promise<never>(() => undefined)
    await expect(withTimeout(stuck, 10, 'stuck work')).rejects.toThrow('stuck work timed out after 10 ms')
    await expect(withTimeout(new Promise<never>(() => undefined), 10, 'stuck work'))
      .rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
  })
})

describe('rendering', () => {
  it('renders a scene to SVG and PNG through Excalidraw’s exporter', async () => {
    const rendered = await renderScene(
      {
        elements: [
          { id: 'box', type: 'rectangle', x: 0, y: 0, width: 120, height: 60, strokeColor: '#1971c2', backgroundColor: '#a5d8ff', seed: 1, version: 1, versionNonce: 1, index: 'a0' },
          { id: 'label', type: 'text', x: 20, y: 20, width: 60, height: 20, text: 'hello', fontSize: 16, seed: 2, version: 1, versionNonce: 1, index: 'a1' },
        ],
        appState: { viewBackgroundColor: '#ffffff' },
      },
      { format: 'svg', scale: 1, transparent: false, background: '#ffffff' },
    )
    expect(rendered.data.toString('utf8')).toContain('<svg')
    expect(rendered.width).toBeGreaterThan(0)

    const png = await renderScene(
      {
        elements: [{ id: 'box', type: 'rectangle', x: 0, y: 0, width: 40, height: 40, seed: 3, version: 1, versionNonce: 1, index: 'a0' }],
        appState: {},
        files: { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
      },
      { format: 'png', scale: 2, transparent: true, background: null },
    )
    expect(png.data.subarray(0, 4).toString('hex')).toBe('89504e47')
    expect(png.data.length).toBeGreaterThan(0)
  })

  it('serializes concurrent renders onto the shared browser', async () => {
    const options = { format: 'svg', scale: 1, transparent: false, background: '#ffffff' } as const
    const scene = { elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, seed: 1, version: 1, versionNonce: 1, index: 'a0' }], appState: {} }
    const [first, second] = await Promise.all([renderScene(scene, options), renderScene(scene, options)])
    expect(first.width).toBe(second.width)
  })

  it('exports and screenshots the workspace drawing end to end', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await drawScene(target, [
      { type: 'rectangle', x: 0, y: 0, width: 100, height: 50, text: 'start' },
      { type: 'arrow', x: 120, y: 25, width: 80, height: 0, points: [[0, 0], [80, 0]] },
    ])
    const svg = await exportScene(target, { format: 'svg' })
    expect((await readFile(svg.path, 'utf8')).includes('<svg')).toBe(true)
    expect(svg.width).toBeGreaterThan(0)
    const png = await exportScene(target, { format: 'png', scale: 2, transparent: true })
    expect(png.bytes).toBeGreaterThan(0)
    const screenshot = await screenshotScene(target, { scale: 2 })
    expect(screenshot.width).toBeGreaterThan(0)
    expect(screenshot.height).toBeGreaterThan(0)
    expect(screenshot.path.endsWith('.png')).toBe(true)
  })
})

describe('shutdown', () => {
  it('closes a started browser and refuses later renders', async () => {
    await closeRenderer()
    await expect(renderScene({ elements: [], appState: {} }, {
      format: 'svg', scale: 1, transparent: false, background: null,
    })).rejects.toThrow('shutting down')
    await expect(closeRenderer()).resolves.toBeUndefined()
  })

  it('is a no-op when no browser ever started', async () => {
    vi.resetModules()
    const fresh = await import('../src/render.ts')
    await expect(fresh.closeRenderer()).resolves.toBeUndefined()
  })

  it('closes a renderer whose start failed', async () => {
    vi.resetModules()
    const fresh = await import('../src/render.ts')
    await expect(fresh.renderScene({ elements: [], appState: {} }, {
      format: 'svg', scale: 1, transparent: false, background: null, chromePath: process.execPath,
    })).rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
    await expect(fresh.closeRenderer()).resolves.toBeUndefined()
  })

  it('reports a browser that cannot launch, then recovers on the next call', async () => {
    vi.resetModules()
    const fresh = await import('../src/render.ts')
    const failing = { format: 'svg', scale: 1, transparent: false, background: null, chromePath: process.execPath } as const
    const scene = { elements: [], appState: {} }
    await expect(fresh.renderScene(scene, failing)).rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
    // A second attempt drops the broken renderer and starts a fresh one.
    await expect(fresh.renderScene(scene, failing)).rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
    const recovered = await fresh.renderScene(scene, { format: 'svg', scale: 1, transparent: false, background: null })
    expect(typeof recovered.width).toBe('number')
    await fresh.closeRenderer()
  })
})
