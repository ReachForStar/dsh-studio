/** Excalidraw official renderer: real headless-Chrome SVG/PNG output and browser discovery. */
import { access } from 'node:fs/promises'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ExcalidrawToolError } from '../src/errors.ts'
import { closeRenderer, findChrome, renderScene } from '../src/render.ts'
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
  it('accepts an executable override and rejects a missing one', async () => {
    await expect(findChrome(process.execPath)).resolves.toBe(process.execPath)
    await expect(findChrome('/definitely/not/a/browser')).rejects.toBeInstanceOf(ExcalidrawToolError)
    await expect(findChrome('/definitely/not/a/browser')).rejects.toMatchObject({ code: 'EXCALIDRAW_RENDER_UNAVAILABLE' })
  })

  it('reports the detected browser as executable', async () => {
    const error = await findChrome().catch((reason: unknown) => reason)
    if (error instanceof ExcalidrawToolError) {
      expect(error.code).toBe('EXCALIDRAW_RENDER_UNAVAILABLE')
      return
    }
    await access(error as string)
  })
})

describe.skipIf(!hasBrowser)('official rendering', () => {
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
      { elements: [{ id: 'box', type: 'rectangle', x: 0, y: 0, width: 40, height: 40, seed: 3, version: 1, versionNonce: 1, index: 'a0' }], appState: {} },
      { format: 'png', scale: 2, transparent: true, background: null },
    )
    expect(png.data.subarray(0, 4).toString('hex')).toBe('89504e47')
    expect(png.data.length).toBeGreaterThan(0)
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
