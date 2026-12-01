/** Drawing management: create, update, delete and list workspace drawings. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDrawing, deleteDrawing, listDrawings, updateDrawing } from '../src/drawings.ts'
import { ExcalidrawToolError } from '../src/errors.ts'
import { sceneTarget, writeScene } from '../src/scene.ts'

const TEST_ROOT = join(process.cwd(), 'tmp', 'excalidraw-tests')
const workspaces: string[] = []

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function workspace(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true })
  const dir = await mkdtemp(join(TEST_ROOT, 'drawings-'))
  workspaces.push(dir)
  return dir
}

describe('createDrawing', () => {
  it('creates an empty named drawing', async () => {
    const root = await workspace()
    const created = await createDrawing(root, 'flow')
    expect(created).toMatchObject({ ok: true, drawing: 'flow', elementCount: 0 })
    expect(await readFile(sceneTarget(root, 'flow').scenePath, 'utf8')).toContain('"elements":[]')
  })

  it('generates an id when none is requested', async () => {
    const root = await workspace()
    const created = await createDrawing(root)
    expect(created.drawing).toMatch(/^drawing-[0-9a-f]+$/)
  })

  it('initializes the drawing from a supplied scene', async () => {
    const root = await workspace()
    const created = await createDrawing(root, 'flow', JSON.stringify({
      elements: [{ id: 'a', type: 'rectangle' }],
      appState: {},
    }))
    expect(created.elementCount).toBe(1)
    expect(typeof created.previewSvg).toBe('string')
  })

  it('treats an empty scene string as an empty drawing', async () => {
    const root = await workspace()
    await expect(createDrawing(root, 'flow', '')).resolves.toMatchObject({ elementCount: 0 })
  })

  it('refuses to overwrite an existing drawing', async () => {
    const root = await workspace()
    await createDrawing(root, 'flow')
    await expect(createDrawing(root, 'flow')).rejects.toThrow('already exists')
    await expect(createDrawing(root, 'flow')).rejects.toBeInstanceOf(ExcalidrawToolError)
  })

  it('reports an invalid initial scene under the creating tool name', async () => {
    const root = await workspace()
    await expect(createDrawing(root, 'flow', '{'))
      .rejects.toThrow('excalidraw_create_drawing: `scene` is not valid JSON')
  })
})

describe('updateDrawing', () => {
  it('replaces the content of an existing drawing', async () => {
    const root = await workspace()
    await createDrawing(root, 'flow')
    const updated = await updateDrawing(root, 'flow', JSON.stringify({ elements: [], appState: {} }))
    expect(updated).toMatchObject({ drawing: 'flow', elementCount: 0 })
  })

  it('refuses an update for a missing drawing', async () => {
    const root = await workspace()
    await expect(updateDrawing(root, 'missing', '{}')).rejects.toThrow('drawing not found')
  })

  it('reports an invalid scene under the updating tool name', async () => {
    const root = await workspace()
    await createDrawing(root, 'flow')
    await expect(updateDrawing(root, 'flow', '{'))
      .rejects.toThrow('excalidraw_update_drawing: `scene` is not valid JSON')
  })
})

describe('deleteDrawing', () => {
  it('deletes an existing drawing', async () => {
    const root = await workspace()
    await createDrawing(root, 'flow')
    await expect(deleteDrawing(root, 'flow')).resolves.toMatchObject({ drawing: 'flow', deleted: true })
    await expect(deleteDrawing(root, 'flow')).rejects.toThrow('drawing not found')
  })

  it('rethrows a filesystem failure that is not a missing file', async () => {
    const root = await workspace()
    const target = sceneTarget(root, 'flow')
    await mkdir(target.scenePath, { recursive: true })
    await expect(deleteDrawing(root, 'flow')).rejects.toMatchObject({ code: 'EISDIR' })
  })
})

describe('listDrawings', () => {
  it('reports an empty workspace', async () => {
    const root = await workspace()
    await expect(listDrawings(root)).resolves.toMatchObject({ count: 0, drawings: [] })
  })

  it('lists the default drawing first, then named drawings in id order', async () => {
    const root = await workspace()
    await writeScene(sceneTarget(root), JSON.stringify({ elements: [{ id: 'a', type: 'rectangle' }], appState: {} }))
    await createDrawing(root, 'zeta')
    await createDrawing(root, 'alpha')
    const listed = await listDrawings(root)
    expect(listed.count).toBe(3)
    expect(listed.drawings.map(entry => entry.id)).toEqual(['default', 'alpha', 'zeta'])
    expect(listed.drawings[0]!.elementCount).toBe(1)
    expect(typeof listed.drawings[0]!.bytes).toBe('number')
    expect(typeof listed.drawings[0]!.updatedAt).toBe('string')
  })

  it('ignores files that are not addressable drawing ids', async () => {
    const root = await workspace()
    await mkdir(join(root, '.dsh', 'excalidraw', 'drawings'), { recursive: true })
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings', 'notes.txt'), 'x', 'utf8')
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings', 'bad name.json'), '{}', 'utf8')
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings', 'default.json'), '{}', 'utf8')
    await expect(listDrawings(root)).resolves.toMatchObject({ count: 0 })
  })

  it('reports a corrupt drawing file with its error', async () => {
    const root = await workspace()
    await createDrawing(root, 'flow')
    await writeFile(sceneTarget(root, 'flow').scenePath, '{', 'utf8')
    const listed = await listDrawings(root)
    expect(listed.drawings[0]!.id).toBe('flow')
    expect(listed.drawings[0]!.error).toContain('corrupted')
  })

  it('rethrows a readdir failure that is not a missing directory', async () => {
    const root = await workspace()
    await writeFile(join(root, 'blocked'), 'x', 'utf8')
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(join(root, '.dsh', 'excalidraw', 'drawings'), 'x', 'utf8')
    await expect(listDrawings(root)).rejects.toMatchObject({ code: 'ENOTDIR' })
  })


})
