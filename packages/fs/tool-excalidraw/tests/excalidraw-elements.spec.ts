/** Element-level scene operations: CRUD, layout transforms, image insertion. */
import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  addImage,
  createElements,
  deleteElements,
  getElement,
  LAYOUT_ACTIONS,
  layoutScene,
  updateElement,
  type LayoutAction,
} from '../src/elements.ts'
import { ExcalidrawToolError } from '../src/errors.ts'
import { drawScene, SCENE_RELATIVE, sceneTarget, writeScene } from '../src/scene.ts'

const TEST_ROOT = join(process.cwd(), 'tmp', 'excalidraw-tests')
const workspaces: string[] = []

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function workspace(): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true })
  const dir = await mkdtemp(join(TEST_ROOT, 'elements-'))
  workspaces.push(dir)
  return dir
}

async function sceneOnDisk(root: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(root, SCENE_RELATIVE), 'utf8')) as Record<string, unknown>
}

/** A one-pixel PNG that `image-size` and the signature check both accept. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK8sAAAAASUVORK5CYII=',
  'base64',
)

/** A bare element list ready for `writeScene`. */
function sceneOf(elements: unknown[], files?: Record<string, unknown>): string {
  return JSON.stringify({ elements, appState: {}, ...(files === undefined ? {} : { files }) })
}

describe('create, read, update and delete elements', () => {
  it('appends raw elements, generating ids and filling geometry defaults', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const result = await createElements(target, [
      { type: 'rectangle', x: 0, y: 0 },
      { id: 'named', type: 'text', text: 'hi' },
    ])
    expect(result).toMatchObject({ ok: true, added: 2, skipped: 0, totalElements: 2 })
    expect(result.ids[1]).toBe('named')
    expect(result.previewSvg).toContain('<svg')
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements[0]).toMatchObject({ width: 0, height: 0 })
    expect(typeof elements[0]!['index']).toBe('string')
  })

  it('rejects duplicate ids against the existing scene and inside one batch', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await createElements(target, [{ id: 'a', type: 'rectangle' }])
    await expect(createElements(target, [{ id: 'a', type: 'rectangle' }])).rejects.toThrow('already exists')
    await expect(createElements(target, [
      { id: 'b', type: 'rectangle' },
      { id: 'b', type: 'ellipse' },
    ])).rejects.toThrow('already exists')
  })

  it('allows replace to reuse ids from the discarded list', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await createElements(target, [{ id: 'a', type: 'rectangle' }])
    const replaced = await createElements(target, [{ id: 'a', type: 'ellipse', width: 5, height: 5 }], 'replace')
    expect(replaced).toMatchObject({ ids: ['a'], totalElements: 1 })
    expect((await sceneOnDisk(root))['elements']).toMatchObject([{ id: 'a', type: 'ellipse' }])
  })

  it('rejects unusable element batches', async () => {
    const target = sceneTarget(await workspace())
    await expect(createElements(target, [] as never)).rejects.toThrow('non-empty')
    await expect(createElements(target, new Array(257).fill({ type: 'rectangle' }))).rejects.toThrow('at most 256')
    await expect(createElements(target, [{ type: 'rectangle' }], 'merge')).rejects.toThrow('append')
    await expect(createElements(target, [null])).rejects.toThrow('must be an object')
    await expect(createElements(target, [{}])).rejects.toThrow('non-empty `type`')
    await expect(createElements(target, [{ type: 'rectangle', id: 5 }])).rejects.toThrow('`id` must be')
    await expect(createElements(target, [{ type: 'rectangle', x: 'left' }])).rejects.toThrow('finite number')
    await expect(createElements(target, [JSON.parse('{"type":"rectangle","__proto__":{"polluted":true}}')]))
      .rejects.toThrow('not an allowed field')
  })

  it('rejects a corrupt scene instead of silently resetting it', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(target.scenePath, '{', 'utf8')
    await expect(createElements(target, [{ type: 'rectangle' }])).rejects.toThrow('corrupted')
    await expect(getElement(target, 'a')).rejects.toThrow('corrupted')
    await expect(updateElement(target, 'a', {})).rejects.toThrow('corrupted')
    await expect(deleteElements(target, ['a'])).rejects.toThrow('corrupted')
    await expect(layoutScene(target, 'lock')).rejects.toThrow('corrupted')
    await expect(addImage(target, { path: 'x.png' })).rejects.toThrow('file not found')
  })

  it('returns one element with its list position and clones it', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([{ id: 'a', type: 'rectangle', x: 1 }]))
    const result = await getElement(target, 'a')
    expect(result).toMatchObject({ id: 'a', index: 0 })
    result.element['x'] = 99
    expect((await sceneOnDisk(root))['elements']).toMatchObject([{ id: 'a', x: 1 }])
  })

  it('fails get for an unknown id', async () => {
    const target = sceneTarget(await workspace())
    await expect(getElement(target, 'missing')).rejects.toThrow('element not found')
  })

  it('shallow-merges a patch, refreshing the version', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([{ id: 'a', type: 'rectangle', x: 1, version: 3, versionNonce: 7, updated: 1 }]))
    const result = await updateElement(target, 'a', { x: 5, locked: true })
    expect(result.element).toMatchObject({ x: 5, locked: true, version: 4 })
    expect((await sceneOnDisk(root))['elements']).toMatchObject([{ id: 'a', x: 5, locked: true }])
  })

  it('rejects patches that cannot be applied', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([{ id: 'a', type: 'rectangle' }]))
    const polluted = JSON.parse('{"__proto__":{}}') as Record<string, unknown>
    await expect(updateElement(target, 'a', polluted)).rejects.toThrow('not an allowed field')
    await expect(updateElement(target, 'missing', {})).rejects.toThrow('element not found')
    await expect(updateElement(target, 'a', { id: 'b' })).rejects.toThrow('`id` cannot be changed')
    await expect(updateElement(target, 'a', { type: 'ellipse' })).rejects.toThrow('`type` cannot be changed')
    await expect(updateElement(target, 'a', { isDeleted: true })).rejects.toThrow('unrenderable')
    await expect(updateElement(target, 'a', { status: 'pending', fileId: undefined }))
      .resolves.toMatchObject({ id: 'a' })
  })

  it('turns an updated image without a file into a rejected patch', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([{ id: 'img', type: 'image', fileId: 'f1' }], {
      f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' },
    }))
    await expect(updateElement(target, 'img', { fileId: '' })).rejects.toThrow('unrenderable')
    await expect(updateElement(target, 'img', { status: 'pending' })).rejects.toThrow('unrenderable')
  })

  it('deletes bound labels with their container and clears references', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'box', type: 'rectangle', version: 1, boundElements: [{ type: 'text', id: 'label' }] },
      { id: 'label', type: 'text', text: 'hi', containerId: 'box' },
      { id: 'arrow', type: 'arrow', startBinding: { elementId: 'box' }, endBinding: { elementId: 'gone' } },
      { id: 'img', type: 'image', fileId: 'f1' },
      'primitive',
    ], {
      f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' },
      f2: { id: 'f2', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' },
    }))
    const before = ((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[0]!['version'] as number
    const result = await deleteElements(target, ['box', 'img', 'missing'])
    expect(result).toMatchObject({ deleted: ['box', 'label', 'img'], missing: ['missing'] })
    const after = await sceneOnDisk(root)
    const elements = after['elements'] as Record<string, unknown>[]
    expect(elements.map(element => element['id'])).toEqual(['arrow'])
    expect(elements[0]).toMatchObject({ startBinding: null, endBinding: { elementId: 'gone' } })
    expect(after['files']).toBeUndefined()
    expect(before).toBeGreaterThan(0)
  })

  it('keeps a cleared binding list out of the file and bumps the version', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', version: 1, boundElements: [{ type: 'arrow', id: 'x' }, { type: 'text', id: 'y' }] },
      { id: 'x', type: 'arrow' },
    ]))
    await deleteElements(target, ['x'])
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements[0]!['boundElements']).toEqual([{ type: 'text', id: 'y' }])
    expect(elements[0]!['version']).toBe(2)
  })

  it('rejects an empty delete list', async () => {
    const target = sceneTarget(await workspace())
    await expect(deleteElements(target, [] as never)).rejects.toThrow('non-empty array')
  })
})

describe('element data guards', () => {
  it('walks arrays of primitive values without rejecting them', async () => {
    const target = sceneTarget(await workspace())
    await expect(createElements(target, [{ type: 'rectangle', label: [1, 2, 3] }])).resolves.toMatchObject({ added: 1 })
  })

  it('rejects prototype-polluting keys nested in arrays and deep structures', async () => {
    const target = sceneTarget(await workspace())
    const nested = JSON.parse('{"type":"rectangle","points":[[{"__proto__":{"x":1}}]]}') as Record<string, unknown>
    await expect(createElements(target, [nested])).rejects.toThrow('not an allowed field')
    let deep: Record<string, unknown> = { type: 'rectangle' }
    for (let index = 0; index < 70; index += 1) deep = { type: 'rectangle', nested: deep }
    await expect(createElements(target, [deep])).rejects.toThrow('nests too deeply')
  })

  it('rejects image elements that cannot render', async () => {
    const target = sceneTarget(await workspace())
    await expect(createElements(target, [{ type: 'image' }])).rejects.toThrow('needs `fileId`')
    await expect(createElements(target, [{ type: 'image', fileId: 'missing' }])).rejects.toThrow('not embedded')
  })

  it('rejects a non-array element list', async () => {
    const target = sceneTarget(await workspace())
    await expect(createElements(target, 'x' as never)).rejects.toThrow('must be an array')
  })

  it('prunes unreferenced files while keeping referenced ones', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'img', type: 'image', fileId: 'f1' },
      { id: 'kept', type: 'image', fileId: 'f2' },
    ], {
      f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' },
      f2: { id: 'f2', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' },
    }))
    await deleteElements(target, ['img'])
    const files = (await sceneOnDisk(root))['files'] as Record<string, unknown>
    expect(Object.keys(files)).toEqual(['f2'])
  })

  it('clears the container link of a surviving label', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'box', type: 'rectangle', version: 1 },
      { id: 'label', type: 'text', text: 'hi', containerId: 'box', version: 1 },
    ]))
    await deleteElements(target, ['box'])
    const labels = ((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[0]!
    expect(labels).toMatchObject({ containerId: null, version: 2 })
  })
})

describe('large scenes', () => {
  it('omits previews for layout and image results on a huge canvas', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const long = 'w'.repeat(400)
    await writeScene(target, sceneOf(Array.from({ length: 200 }, (_, index) => ({
      id: `e${index}`, type: 'text', x: index, y: 0, width: 10, height: 10, text: long,
    }))))
    expect((await layoutScene(target, 'lock')).previewSvg).toBeUndefined()
    await writeFile(join(root, 'pixel.png'), PNG)
    expect((await addImage(target, { path: 'pixel.png' })).previewSvg).toBeUndefined()
  })

  it('omits previews that would exceed the SVG cap', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    const long = 'w'.repeat(400)
    await writeScene(target, sceneOf(Array.from({ length: 200 }, (_, index) => ({
      id: `e${index}`, type: 'text', x: index, y: 0, width: 10, height: 10, text: long,
    }))))
    const created = await createElements(target, [{ type: 'rectangle', x: 0, y: 0, width: 1, height: 1 }])
    expect(created.previewSvg).toBeUndefined()
    const updated = await updateElement(target, 'e0', { x: 1 })
    expect(updated.previewSvg).toBeUndefined()
  })
})

describe('malformed scene data', () => {
  /** A scene whose elements carry missing or wrongly typed fields. */
  async function messyScene(): Promise<{ root: string; target: ReturnType<typeof sceneTarget> }> {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { type: 'rectangle' },
      { id: 7, type: 'rectangle' },
      { id: 'b', type: 'rectangle', version: 'x', boundElements: [7, { type: 'text' }], startBinding: { elementId: 'b' } },
      { id: 'c', type: 'text', containerId: 'b', boundElements: [{ type: 'text', id: 'kept' }] },
      { id: 'd', type: 'arrow', endBinding: { elementId: 'missing' } },
    ]))
    return { root, target }
  }

  it('appends to a scene whose ids are not all strings', async () => {
    const { target } = await messyScene()
    const created = await createElements(target, [{ type: 'rectangle', index: 'a0', updated: 1 }])
    expect(created.added).toBe(1)
  })

  it('deletes a container from a messy scene', async () => {
    const { root } = await messyScene()
    const target = sceneTarget(root)
    const result = await deleteElements(target, ['b'])
    expect(result.deleted).toEqual(['b'])
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements).toHaveLength(4)
    expect(elements.find(element => element['id'] === 'c')).toMatchObject({ containerId: null })
  })

  it('lays out and duplicates messy elements', async () => {
    const { root } = await messyScene()
    const target = sceneTarget(root)
    expect((await layoutScene(target, 'lock')).affected).toBe(5)
    const duplicated = await layoutScene(target, 'duplicate', { ids: ['b'] })
    expect(duplicated.affected).toBe(2)
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    const clone = elements[elements.length - 1]!
    expect(clone['id']).toBeDefined()
  })

  it('groups elements that have no group list', async () => {
    const { root } = await messyScene()
    const target = sceneTarget(root)
    const grouped = await layoutScene(target, 'group')
    expect(grouped.affected).toBe(5)
    expect((await sceneOnDisk(root))['elements']).toHaveLength(5)
  })
})

describe('untyped element fields', () => {
  /** A scene whose elements expose the untyped field combinations a canvas can produce. */
  async function untypedScene(): Promise<{ root: string; target: ReturnType<typeof sceneTarget> }> {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { type: 'rectangle' },
      { id: 'grouped', type: 'rectangle', groupIds: ['g1', 7] },
      { id: 'string-groups', type: 'rectangle', groupIds: 'x' },
      { id: 'box', type: 'rectangle', version: 1, boundElements: [{ type: 'text', id: 'label' }] },
      { id: 'label', type: 'text', containerId: 'box', groupIds: [] },
      { id: 'arrow', type: 'arrow', startBinding: {}, endBinding: { elementId: 'missing' } },
      { id: 'img', type: 'image', fileId: 'f1', containerId: 5 },
    ], { f1: { id: 'f1', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } }))
    return { root, target }
  }

  it('duplicates every element, including ones without an id', async () => {
    const { root, target } = await untypedScene()
    const duplicated = await layoutScene(target, 'duplicate')
    expect(duplicated.affected).toBe(7)
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements).toHaveLength(14)
    const clones = elements.slice(7)
    expect(clones[0]!['id']).toBeUndefined()
    const groupedClone = clones[1]!
    expect(groupedClone['groupIds']).toEqual([expect.stringMatching(/^group-/)] as never)
    expect(clones[6]!['containerId']).toBeNull()
    expect(clones[5]!['startBinding']).toBeNull()
    expect(clones[5]!['endBinding']).toBeNull()
  })

  it('lays out a scene file whose elements carry no group list', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await mkdir(join(root, '.dsh', 'excalidraw'), { recursive: true })
    await writeFile(target.scenePath, JSON.stringify({
      elements: [{ id: 'a', type: 'rectangle' }, { id: 'b', type: 'rectangle' }],
      appState: {},
    }), 'utf8')
    const locked = await layoutScene(target, 'lock', { ids: ['a'] })
    expect(locked.ids).toEqual(['a'])
  })

  it('ungroups a raw scene whose group list is not an array', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', groupIds: 'x' },
      { id: 'b', type: 'rectangle', groupIds: ['g'] },
    ]))
    const removed = await layoutScene(target, 'ungroup')
    expect(removed.removedGroups).toEqual(['g'])
    expect(removed.affected).toBe(2)
  })

  it('groups, ungroups and lays out elements with untyped group lists', async () => {
    const { root, target } = await untypedScene()
    const grouped = await layoutScene(target, 'group')
    expect(grouped.groupId).toBeDefined()
    const stringGroups = ((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])
      .find(element => element['id'] === 'string-groups')!
    expect(Array.isArray(stringGroups['groupIds'])).toBe(true)
    const removed = await layoutScene(target, 'ungroup')
    expect(removed.removedGroups).toEqual(expect.arrayContaining([grouped.groupId]))
    await expect(layoutScene(target, 'lock', { ids: ['string-groups', 'grouped'] }))
      .resolves.toMatchObject({ affected: 2 })
  })

  it('clears the last bound label and keeps the file list intact', async () => {
    const { root, target } = await untypedScene()
    await deleteElements(target, ['label'])
    const box = ((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])
      .find(element => element['id'] === 'box')!
    expect(box['boundElements']).toBeNull()
    expect((await sceneOnDisk(root))['files']).toBeDefined()
  })
})

describe('layout transforms', () => {
  it('aligns to every edge and centre', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
      { id: 'b', type: 'rectangle', x: 50, y: 30, width: 20, height: 20 },
    ]))
    const actions: LayoutAction[] = ['align-left', 'align-center-h', 'align-right', 'align-top', 'align-middle', 'align-bottom']
    for (const action of actions) {
      const result = await layoutScene(target, action)
      expect(result).toMatchObject({ ok: true, action, affected: 2 })
      expect(result.ids).toHaveLength(2)
      await writeScene(target, sceneOf([
        { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
        { id: 'b', type: 'rectangle', x: 50, y: 30, width: 20, height: 20 },
      ]))
    }
  })

  it('distributes horizontally and vertically', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
      { id: 'b', type: 'rectangle', x: 20, y: 20, width: 10, height: 10 },
      { id: 'c', type: 'rectangle', x: 100, y: 100, width: 10, height: 10 },
    ]))
    await expect(layoutScene(target, 'distribute-h')).resolves.toMatchObject({ affected: 3 })
    await expect(layoutScene(target, 'distribute-v')).resolves.toMatchObject({ affected: 3 })
  })

  it('groups, ungroups and reports the removed group ids', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle' },
      { id: 'b', type: 'rectangle' },
    ]))
    const grouped = await layoutScene(target, 'group')
    expect(grouped.groupId).toMatch(/^group-/)
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements[0]!['groupIds']).toEqual([grouped.groupId])
    const ungrouped = await layoutScene(target, 'ungroup')
    expect(ungrouped.removedGroups).toEqual([grouped.groupId])
    expect((await sceneOnDisk(root))['elements']).toMatchObject([{ groupIds: [] }, { groupIds: [] }])
  })

  it('ungroups only the requested groups', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', groupIds: ['g1', 'g2'] },
      { id: 'b', type: 'rectangle', groupIds: ['g2'] },
    ]))
    const result = await layoutScene(target, 'ungroup', { groupIds: ['g1'] })
    expect(result.removedGroups).toEqual(['g1'])
    expect(((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[0]!['groupIds']).toEqual(['g2'])
  })

  it('locks and unlocks a selection', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([{ id: 'a', type: 'rectangle' }]))
    await expect(layoutScene(target, 'lock')).resolves.toMatchObject({ affected: 1 })
    expect(((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[0]!['locked']).toBe(true)
    await layoutScene(target, 'unlock')
    expect(((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[0]!['locked']).toBe(false)
  })

  it('duplicates with fresh ids, remapped groups, labels and arrow bindings', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'box', type: 'rectangle', groupIds: ['g1'], boundElements: [{ type: 'text', id: 'label' }] },
      { id: 'label', type: 'text', text: 'hi', containerId: 'box', groupIds: ['g1'] },
      { id: 'arrow', type: 'arrow', startBinding: { elementId: 'box' }, boundElements: [{ type: 'arrow', id: 'other' }] },
      { id: 'other', type: 'arrow' },
    ]))
    const result = await layoutScene(target, 'duplicate', { ids: ['box'], offsetX: 5, offsetY: 5 })
    expect(result.affected).toBe(2)
    expect(result.affected).toBe(2)
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements).toHaveLength(6)
    const clone = elements[4]!
    expect(clone).toMatchObject({ x: 5, y: 5, version: 1 })
    expect(clone['id']).not.toBe('box')
    expect(clone['groupIds']).not.toEqual(['g1'])
    expect((clone['boundElements'] as Record<string, unknown>[])[0]!['id']).toBe(elements[5]!['id'])
    expect(elements[5]).toMatchObject({ containerId: clone['id'] })
  })

  it('duplicates elements with malformed group and binding fields', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', groupIds: [7, 'g1'], boundElements: [{ type: 'arrow', id: 'gone' }, 'raw'] },
      { id: 'b', type: 'arrow', startBinding: 'raw', endBinding: { elementId: 'gone' } },
    ]))
    const result = await layoutScene(target, 'duplicate', { ids: ['a'] })
    const clones = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(result.affected).toBe(1)
    expect((clones[2]!['groupIds'] as unknown[]).length).toBe(1)
    expect(clones[2]!['boundElements']).toBeNull()
    const arrow = await layoutScene(target, 'duplicate', { ids: ['b'] })
    expect(arrow.affected).toBe(1)
    const arrowClones = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(arrowClones[3]!['startBinding']).toBe('raw')
    expect(arrowClones[3]!['endBinding']).toBeNull()
  })

  it('groups elements that carry no group yet', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle' },
      { id: 'b', type: 'rectangle' },
    ]))
    const grouped = await layoutScene(target, 'group')
    expect(grouped.groupId).toMatch(/^group-/)
    const elements = (await sceneOnDisk(root))['elements'] as Record<string, unknown>[]
    expect(elements.every(element => (element['groupIds'] as unknown[]).length === 1)).toBe(true)
  })

  it('remaps a container id that is outside the duplicated selection', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'outside', type: 'rectangle' },
      { id: 'label', type: 'text', text: 'hi', containerId: 'outside' },
    ]))
    const result = await layoutScene(target, 'duplicate', { ids: ['label'] })
    expect(result.affected).toBe(1)
    const clone = ((await sceneOnDisk(root))['elements'] as Record<string, unknown>[])[2]!
    expect(clone['containerId']).toBeNull()
  })

  it('expands a selection across elements whose groups only partly overlap', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', groupIds: ['g1'] },
      { id: 'b', type: 'rectangle', groupIds: ['g1', 'g2'] },
      { id: 'c', type: 'rectangle', groupIds: ['g2'] },
      { id: 'd', type: 'rectangle' },
      { id: 'e', type: 'rectangle', groupIds: ['g3'] },
      { id: 'f', type: 'rectangle' },
    ]))
    const locked = await layoutScene(target, 'lock', { ids: ['a', 'd'] })
    expect(locked.ids.sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('expands a selection to whole groups and container labels', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeScene(target, sceneOf([
      { id: 'a', type: 'rectangle', groupIds: ['g1'] },
      { id: 'b', type: 'rectangle', groupIds: ['g1'] },
      { id: 'box', type: 'rectangle' },
      { id: 'label', type: 'text', containerId: 'box' },
    ]))
    const result = await layoutScene(target, 'lock', { ids: ['a'] })
    expect(result.ids.sort()).toEqual(['a', 'b'])
    const locked = await layoutScene(target, 'lock', { ids: ['box'] })
    expect(locked.ids.sort()).toEqual(['box', 'label'])
  })

  it('rejects unknown actions, empty drawings and unusable selections', async () => {
    const empty = sceneTarget(await workspace())
    await expect(layoutScene(empty, 'lock')).rejects.toThrow('no elements')
    const target = sceneTarget(await workspace())
    await writeScene(target, sceneOf([{ id: 'a', type: 'rectangle' }]))
    expect(LAYOUT_ACTIONS).not.toContain('duplicate-x')
    await expect(layoutScene(target, 'duplicate-x' as never)).rejects.toThrow('unsupported action')
    await expect(layoutScene(target, 'lock', { ids: [] })).rejects.toThrow('must not be empty')
    await expect(layoutScene(target, 'lock', { ids: ['missing'] })).rejects.toThrow('element not found')
    await expect(layoutScene(target, 'align-left')).rejects.toThrow('needs at least 2 elements')
    await expect(layoutScene(target, 'distribute-h')).rejects.toThrow('needs at least 3 elements')
    await expect(layoutScene(target, 'group')).rejects.toThrow('needs at least 2 elements')
    await expect(layoutScene(target, 'duplicate', { offsetX: Number.NaN })).rejects.toThrow('finite numbers')
  })
})

describe('image intake', () => {
  it('embeds a PNG at its intrinsic size', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'pixel.png'), PNG)
    const result = await addImage(target, { path: 'pixel.png', x: 7, y: 8 })
    expect(result).toMatchObject({ ok: true, width: 1, height: 1, mimeType: 'image/png', bytes: PNG.length })
    const scene = await sceneOnDisk(root)
    const elements = scene['elements'] as Record<string, unknown>[]
    expect(elements[0]).toMatchObject({ type: 'image', x: 7, y: 8, fileId: result.fileId, status: 'saved' })
    expect(scene['files']).toMatchObject({ [result.fileId]: { mimeType: 'image/png' } })
  })

  it('keeps the aspect ratio when only one side is given', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    // A 2x1 PNG built by reusing the 1x1 file is not possible, so this checks
    // the derived width from the intrinsic 1:1 ratio.
    await writeFile(join(root, 'pixel.png'), PNG)
    const byWidth = await addImage(target, { path: 'pixel.png', width: 30 })
    expect(byWidth).toMatchObject({ width: 30, height: 30 })
    const byHeight = await addImage(target, { path: 'pixel.png', height: 40 })
    expect(byHeight).toMatchObject({ width: 40, height: 40 })
    const both = await addImage(target, { path: 'pixel.png', width: 12, height: 34 })
    expect(both).toMatchObject({ width: 12, height: 34 })
  })

  it('rejects paths, formats, sizes and content that do not match', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await expect(addImage(target, { path: '   ' })).rejects.toThrow('`path` is required')
    await expect(addImage(target, { path: '../x.png' })).rejects.toThrow('inside the workspace')
    await expect(addImage(target, { path: 'x.txt' })).rejects.toThrow('unsupported image type')
    await expect(addImage(target, { path: 'missing.png' })).rejects.toThrow('file not found')
    await writeFile(join(root, 'fake.png'), 'not a png')
    await expect(addImage(target, { path: 'fake.png' })).rejects.toThrow('not a readable')
    await writeFile(join(root, 'renamed.jpg'), PNG)
    await expect(addImage(target, { path: 'renamed.jpg' })).rejects.toThrow('not image/jpeg')
    await writeFile(join(root, 'pixel.png'), PNG)
    await expect(addImage(target, { path: 'pixel.png', width: 0 })).rejects.toThrow('positive number')
    await expect(addImage(target, { path: 'pixel.png', height: -1 })).rejects.toThrow('positive number')
    await expect(addImage(target, { path: 'pixel.png', x: Number.NaN })).rejects.toThrow('finite numbers')
  })

  it('rejects an oversized file before reading it', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'huge.png'), PNG)
    await truncate(join(root, 'huge.png'), 10 * 1024 * 1024 + 1)
    await expect(addImage(target, { path: 'huge.png' })).rejects.toThrow('above the')
  })

  it('rejects an image whose size cannot be determined', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'size.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    await expect(addImage(target, { path: 'size.svg' })).rejects.toThrow('not a readable')
  })

  it('rejects an image with no readable dimensions', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    // A truncated PNG whose header still identifies the format.
    await writeFile(join(root, 'short.png'), PNG.subarray(0, 20))
    await expect(addImage(target, { path: 'short.png' })).rejects.toThrow(ExcalidrawToolError)
  })
})

describe('layout through the draw tool', () => {
  it('keeps drawn shapes beside images', async () => {
    const root = await workspace()
    const target = sceneTarget(root)
    await writeFile(join(root, 'pixel.png'), PNG)
    await addImage(target, { path: 'pixel.png' })
    const result = await drawScene(target, [{ type: 'rectangle', x: 0, y: 0, width: 5, height: 5 }])
    expect(result.totalElements).toBe(2)
    expect((await sceneOnDisk(root))['files']).toBeDefined()
  })
})
