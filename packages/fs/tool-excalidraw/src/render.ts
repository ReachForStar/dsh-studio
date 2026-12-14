/**
 * Excalidraw-native scene rendering. Excalidraw's own export runs in a local
 * headless Chrome, so hand-drawn texture, embedded images, font subsetting and
 * wrapped text match what the Web canvas exports. A browser is required because
 * the export path measures text and rasterizes through a real canvas.
 *
 * The browser starts lazily and is reused; {@link closeRenderer} releases it so
 * the Host process can exit.
 * @module
 */

import { createServer } from 'node:http'
import { constants } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { delimiter, dirname, join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright-core'
import { rendererError } from './errors.ts'

const require = createRequire(import.meta.url)

/** Supported output formats. */
export type RenderFormat = 'svg' | 'png'

/** Scene data handed to Excalidraw's exporter. */
export interface RenderScene {
  readonly elements: readonly unknown[]
  readonly appState: Record<string, unknown>
  readonly files?: Record<string, unknown>
}

/** Options for one render. */
export interface RenderOptions {
  readonly format: RenderFormat
  /** Output scale for PNG; 1 keeps Excalidraw's natural pixel size. */
  readonly scale: number
  readonly transparent: boolean
  /** Background color, or null for the Excalidraw default. */
  readonly background: string | null
  /** Browser executable to use instead of the detected one. */
  readonly chromePath?: string
}

/** A renderer callable, so scene orchestration can run without a browser in unit tests. */
export type RenderSceneFn = (scene: RenderScene, options: RenderOptions) => Promise<RenderedScene>

/** Rendered bytes plus the image dimensions. */
export interface RenderedScene {
  readonly data: Buffer
  readonly width: number
  readonly height: number
}

/** Browser-side bridge installed by {@link BRIDGE_HTML}. */
interface Bridge {
  svg(payload: BridgePayload): Promise<{ svg: string; width: number; height: number }>
  png(payload: BridgePayload): Promise<{ base64: string; width: number; height: number }>
}

/** Payload shape the bridge expects. */
interface BridgePayload {
  elements: readonly unknown[]
  appState: Record<string, unknown>
  files: Record<string, unknown> | null
  scale: number
  transparent: boolean
  background: string | null
}

/** Browser launch and bridge timeouts; a stuck browser must not hang a tool call. */
const BRIDGE_START_TIMEOUT_MS = 30_000
/** One render timeout; the exporter measures text and rasterizes, so it is slower than launch. */
const RENDER_TIMEOUT_MS = 120_000

/**
 * Bridge page. Excalidraw's export functions come straight from the package, so
 * the rendering pipeline is the official one; the page only adapts the JSON
 * payload and serializes results.
 */
const BRIDGE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"></head><body>
<script type="module">
import { exportToSvg, exportToBlob, MIME_TYPES } from '/utils.js'

function dataOf(payload) {
  return {
    elements: payload.elements,
    appState: {
      ...payload.appState,
      exportBackground: !payload.transparent,
      viewBackgroundColor: payload.background || payload.appState.viewBackgroundColor || '#ffffff',
      exportWithDarkMode: false,
      exportPadding: 10,
      exportScale: payload.scale,
    },
    files: payload.files || null,
  }
}

window.excalidrawBridge = {
  async svg(payload) {
    const el = await exportToSvg({ data: dataOf(payload), config: { exportPadding: 10 } })
    return { svg: el.outerHTML, width: el.width.baseVal.value, height: el.height.baseVal.value }
  },
  async png(payload) {
    const blob = await exportToBlob({
      data: dataOf(payload),
      config: {
        mimeType: MIME_TYPES.png,
        scale: payload.scale,
        padding: 10,
        canvasBackgroundColor: payload.transparent ? false : (payload.background || '#ffffff'),
      },
    })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    // Chunk the conversion: byte-at-a-time concatenation is quadratic on large
    // PNGs and can hit V8's string limit.
    const chunks = []
    const CHUNK = 0x8000
    for (let i = 0; i < bytes.length; i += CHUNK) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)))
    }
    const bitmap = await createImageBitmap(blob)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return { base64: btoa(chunks.join('')), ...size }
  },
}

window.__bridgeReady = true
</script>
</body></html>`

/**
 * Known Chrome/Chromium locations per platform.
 * @param env - environment read for Windows browser roots.
 * @param platform - target platform; defaults to the running one.
 * @returns the candidate executable paths, in preference order.
 */
export function chromeCandidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string[] {
  const windowsRoots = [env['PROGRAMFILES'], env['PROGRAMFILES(X86)'], env['LOCALAPPDATA']]
    .filter((root): root is string => typeof root === 'string' && root.length > 0)
  const windows = windowsRoots.flatMap(root => [
    join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ])
  switch (platform) {
    case 'darwin':
      return [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      ]
    case 'win32':
      return windows
    default:
      return [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/microsoft-edge',
        '/snap/bin/chromium',
      ]
  }
}

/**
 * Describe an unknown failure as a message.
 * @param error - the thrown value.
 * @returns the message of an Error, otherwise the value as a string.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Readable file check that never throws. */
async function isFile(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Locate a Chrome/Chromium executable for rendering.
 * @param chromePath - configured browser executable, or a PATH-style list of candidates.
 * @param env - environment read for platform browser locations.
 * @param platform - target platform; defaults to the running one.
 * @returns the executable path.
 * @throws when nothing usable is installed, so the caller reports a missing
 * browser instead of silently degrading the export.
 */
export async function findChrome(
  chromePath?: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<string> {
  const override = chromePath?.trim()
  if (override !== undefined && override.length > 0) {
    for (const candidate of override.split(delimiter).filter(entry => entry.length > 0)) {
      if (await isFile(candidate)) return candidate
    }
    throw rendererError(`the configured Chrome/Chromium path is not an executable: ${override}`)
  }
  for (const candidate of chromeCandidates(env, platform)) {
    if (await isFile(candidate)) return candidate
  }
  throw rendererError(
    'Excalidraw export needs a local Chrome/Chromium — install Google Chrome '
    + 'or set `chromePath` on the tool-excalidraw plugin row',
  )
}

/** Absolute path of the Excalidraw export bundle, installed under the `@reachforstar/excalidraw-export` alias. */
function bundlePath(): string {
  return require.resolve('@reachforstar/excalidraw-export')
}

/**
 * Serve the bridge page and the export bundle to the headless browser.
 * @param options - `resolveBundle` overrides the export bundle path (tests rely
 * on this to exercise missing and unreadable bundles).
 * @returns the bridge URL and a close hook.
 */
export async function startAssetServer(
  options: { resolveBundle?: () => string } = {},
): Promise<{ url: string; close: () => Promise<void> }> {
  let bundle: Promise<Buffer> | undefined
  const server = createServer((req, res) => {
    /* v8 ignore next -- an HTTP request always carries a URL */
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (path === '/utils.js') {
      let resolved: string
      try {
        // require.resolve is synchronous and can throw; a throw inside the
        // request callback would crash the process.
        resolved = (options.resolveBundle ?? bundlePath)()
      } catch (error) {
        res.writeHead(500, { 'content-type': 'text/plain' })
        res.end(messageOf(error))
        return
      }
      bundle ??= readFile(resolved).catch((error: unknown) => {
        // A transient read failure must not poison the cache forever.
        bundle = undefined
        throw error
      })
      void bundle.then((buffer) => {
        res.writeHead(200, { 'content-type': 'text/javascript', 'content-length': buffer.length })
        res.end(buffer)
      }, (error: unknown) => {
        res.writeHead(500, { 'content-type': 'text/plain' })
        res.end(messageOf(error))
      })
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end(BRIDGE_HTML)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  /* v8 ignore next -- a listening server always reports an AddressInfo */
  const port = (server.address() as { port: number }).port
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error === undefined) resolve()
        else reject(error)
      })
      server.closeAllConnections()
    }),
  }
}

/**
 * Reject after `ms` so a stuck browser cannot hang a tool call forever.
 * @param work - the pending browser operation.
 * @param ms - the time budget in milliseconds.
 * @param label - what the operation does, used in the failure message.
 * @returns the operation result.
 */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolveWork, rejectWork) => {
    const timer = setTimeout(() => {
      rejectWork(rendererError(`${label} timed out after ${ms} ms`))
    }, ms)
    work.then((value) => {
      clearTimeout(timer)
      resolveWork(value)
    }, (error: unknown) => {
      clearTimeout(timer)
      rejectWork(error instanceof Error ? error : rendererError(String(error)))
    })
  })
}

/**
 * Browser flags for one launch.
 * @param uid - the process user id, or undefined on platforms without one.
 * @returns the arguments passed to the browser executable.
 */
export function launchArgs(uid: number | undefined): string[] {
  const args = ['--disable-dev-shm-usage']
  // Root shells (containers) cannot use Chrome's sandbox unless it is set up.
  if (uid === 0) args.push('--no-sandbox')
  return args
}

/** A running headless browser bound to one bridge page. */
class Renderer {
  private constructor(
    private readonly browser: Browser,
    private readonly page: Page,
    private readonly assets: { close: () => Promise<void> },
  ) {}

  /** Launch the browser and open the bridge page. */
  static async start(chromePath?: string): Promise<Renderer> {
    const executablePath = await findChrome(chromePath)
    const assets = await startAssetServer()
    /* v8 ignore next -- Windows has no process.getuid */
    const args = launchArgs(typeof process.getuid === 'function' ? process.getuid() : undefined)
    let browser: Browser | undefined
    try {
      browser = await chromium.launch({ executablePath, headless: true, args })
      const page = await browser.newPage()
      await withTimeout(page.goto(assets.url, { waitUntil: 'load' }), BRIDGE_START_TIMEOUT_MS, 'loading the Excalidraw export bridge')
      await withTimeout(
        /* v8 ignore start -- runs inside the headless page, not in this realm */
        page.waitForFunction(() => (globalThis as { __bridgeReady?: boolean }).__bridgeReady === true),
        /* v8 ignore stop */
        BRIDGE_START_TIMEOUT_MS,
        'starting the Excalidraw export bridge',
      )
      return new Renderer(browser, page, assets)
    } catch (error) {
      await Promise.allSettled([browser?.close(), assets.close()])
      throw rendererError(
        `the Excalidraw export bridge could not start: ${messageOf(error)}`,
        error,
      )
    }
  }

  /** Render one scene. */
  async render(scene: RenderScene, options: RenderOptions): Promise<RenderedScene> {
    const payload: BridgePayload = {
      elements: scene.elements,
      appState: scene.appState,
      files: scene.files ?? null,
      scale: options.scale,
      transparent: options.transparent,
      background: options.background,
    }
    if (options.format === 'svg') {
      const result = await withTimeout(
        this.page.evaluate(
          /* v8 ignore start -- the callback runs inside the headless page */
          async (data: BridgePayload) => {
            const bridge = (globalThis as { excalidrawBridge?: Bridge }).excalidrawBridge
            if (bridge === undefined) throw /* plain-error: 画布场景处理失败按消息返回 */ new Error('the Excalidraw export bridge is not loaded')
            return bridge.svg(data)
          },
          /* v8 ignore stop */
          payload,
        ),
        RENDER_TIMEOUT_MS,
        'rendering the scene to SVG',
      )
      return { data: Buffer.from(result.svg, 'utf8'), width: result.width, height: result.height }
    }
    const result = await withTimeout(
      this.page.evaluate(
        /* v8 ignore start -- the callback runs inside the headless page */
        async (data: BridgePayload) => {
          const bridge = (globalThis as { excalidrawBridge?: Bridge }).excalidrawBridge
          if (bridge === undefined) throw /* plain-error: 画布场景处理失败按消息返回 */ new Error('the Excalidraw export bridge is not loaded')
          return bridge.png(data)
        },
        /* v8 ignore stop */
        payload,
      ),
      RENDER_TIMEOUT_MS,
      'rendering the scene to PNG',
    )
    return { data: Buffer.from(result.base64, 'base64'), width: result.width, height: result.height }
  }

  /** Close the page, the asset server, and the browser; failures are irrelevant once unloading. */
  async close(): Promise<void> {
    await Promise.allSettled([this.page.close(), this.browser.close(), this.assets.close()])
  }
}

/** Shared renderer, created on first use. */
let shared: Promise<Renderer> | undefined
/** Renders are serialized: one page, and font/canvas state is global to it. */
let queue: Promise<unknown> = Promise.resolve()
/** Set on shutdown; queued renders must not restart a browser that is being closed. */
let shuttingDown = false

/**
 * Render a scene with Excalidraw's own exporter.
 * @param scene - elements, app state, and binary files.
 * @param options - format, scale, background handling and browser override.
 * @returns the rendered bytes and image dimensions.
 */
export async function renderScene(scene: RenderScene, options: RenderOptions): Promise<RenderedScene> {
  const run = async (): Promise<RenderedScene> => {
    if (shuttingDown) throw rendererError('the Excalidraw renderer is shutting down')
    try {
      shared ??= Renderer.start(options.chromePath)
      return await (await shared).render(scene, options)
    } catch (error) {
      // A broken browser must not poison later calls: drop it and retry once.
      const current = shared
      shared = undefined
      /* v8 ignore next -- a failing render always leaves the started promise in `current` */
      await current?.then(renderer => renderer.close()).catch(() => undefined)
      throw error
    }
  }
  const pending = queue.then(run, run)
  queue = pending.catch(() => undefined)
  return pending
}

/**
 * Stop the shared browser; safe to call when nothing was started. Renders that
 * are already queued finish or fail before the browser is closed, so the Host
 * cannot leave an orphaned process behind.
 */
export async function closeRenderer(): Promise<void> {
  shuttingDown = true
  const barrier = queue
  const current = shared
  shared = undefined
  // The queue is rebuilt from `pending.catch`, so it always settles.
  await barrier
  if (current === undefined) return
  await current.then(renderer => renderer.close())
}

/** Directory of the export bundle, for diagnostics. */
export const BUNDLE_DIRECTORY = dirname(bundlePath())
