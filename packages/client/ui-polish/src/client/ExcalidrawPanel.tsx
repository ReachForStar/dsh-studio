// Excalidraw canvas view tab: embeds the Excalidraw React component directly
// (no iframe, no separate page) so the whiteboard lives in the DSH document
// and follows its theme natively. The panel loads one workspace drawing through
// /scene/current, hands its elements, embedded image files and app state to
// Excalidraw's imperative API, and persists change notifications back via
// /scene/write. The drawing selector lists the workspace's drawings, which the
// model creates and edits with the excalidraw_* tools. Excalidraw + mermaid are
// inlined into the plugin client bundle; react/react-dom come from the platform.

import { useCallback, useEffect, lazy, Suspense, useMemo, useRef, useState } from 'react'
// Excalidraw loads lazily: its dist entry pulls an extensionless subpath
// (roughjs/bin/rough) that only a bundler resolves, so the client module
// import (roster boot, whole-client test) must not load it eagerly.
import type { Excalidraw as ExcalidrawComponent } from '@excalidraw/excalidraw'
const Excalidraw = lazy(async (): Promise<{ default: typeof ExcalidrawComponent }> => {
  const mod = await import('@excalidraw/excalidraw')
  return { default: mod.Excalidraw }
})
import type { BinaryFileData, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
// Excalidraw ships no auto-injected stylesheet; the tsdown plain-css plugin
// inlines this exact specifier into a <style> tag in the client bundle.
import '@excalidraw/excalidraw/dist/prod/index.css'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the session/workspace slot hooks (useSession/useWorkspaces).
import type { SessionSnapshotSelector } from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { viewedWorkspacePathOf, workspacePathOf } from './panel-workspace.ts'
import css from './ExcalidrawPanel.module.css'

/**
 * Hosting surfaces share the panel: the session-scoped host (if any) supplies
 * `useSession`; the root-scoped paper workbench page has only the global
 * `useSessions` list.
 */
export type ExcalidrawPanelProps = PropsRuntime<'main'>
  & PropsLocale<'ui-polish'>
  & { readonly useSession?: SessionSnapshotSelector }

/**
 * A scene payload: the serializable Excalidraw scene. `files` carries embedded
 * images as Excalidraw binary files, keyed by file id.
 */
interface ScenePayload {
  /** Serialized elements; a scene written without any omits the list. */
  elements?: unknown[]
  appState: Record<string, unknown>
  files?: Record<string, unknown>
}

/** One drawing offered by the selector. */
interface DrawingOption {
  id: string
  elementCount: number
}

/** The drawing backing `scene.json`; the model addresses it as `default`. */
const DEFAULT_DRAWING_ID = 'default'

/**
 * AppState fields worth persisting: the document-level appearance/geometry
 * only. Live runtime state (selection, active tool, editing, dialogs) must not
 * round-trip; Excalidraw supplies correct defaults for it.
 */
const PERSISTED_APPSTATE_KEYS = new Set([
  'viewBackgroundColor',
  // 'theme' is deliberately NOT persisted: the canvas theme always follows the
  // resolved DSH theme (this component's `theme` prop reads it from `useTheme`),
  // so a saved scene must never override it on reload.
  'gridSize',
  'gridStep',
  'exportBackground',
  'exportScale',
  'exportEmbedScene',
  'exportWithDarkMode',
  'currentItemStrokeColor',
  'currentItemBackgroundColor',
  'currentItemFillStyle',
  'currentItemStrokeWidth',
  'currentItemStrokeStyle',
  'currentItemRoughness',
  'currentItemOpacity',
  'currentItemFontFamily',
  'currentItemFontSize',
  'currentItemTextAlign',
  'currentItemStartArrowhead',
  'currentItemEndArrowhead',
  'currentItemRoundness',
  'currentItemArrowType',
  'scrollX',
  'scrollY',
  'zoom',
  'name',
])

/** Keep only the persistable document subset of an AppState record. */
export function sanitizeAppState(appState: object): Record<string, unknown> {
  const clean: Record<string, unknown> = {}
  for (const key of PERSISTED_APPSTATE_KEYS) {
    const value = (appState as Record<string, unknown>)[key]
    if (value === undefined) continue
    if (value instanceof Map || value instanceof Set) continue
    clean[key] = value
  }
  return clean
}

/**
 * A stable fingerprint of a scene's element set, keyed on the identity fields
 * the model's draw tool produces (id/type/text) plus the element count. Field
 * order and runtime fields (seed/versionNonce/index) do not affect it, so the
 * same content yields the same fingerprint regardless of serialization order —
 * this is what lets the poll loop tell "the model drew something new" apart
 * from "the canvas saved its own edits".
 */
export function sceneFingerprint(scene: unknown): string | null {
  const record = (typeof scene === 'object' && scene !== null) ? scene as Record<string, unknown> : null
  if (record === null || !Array.isArray(record['elements'])) return null
  const parts = (record['elements'] as unknown[]).map((raw) => {
    const element = (typeof raw === 'object' && raw !== null) ? raw as Record<string, unknown> : {}
    const id = typeof element['id'] === 'string' ? element['id'] : ''
    const type = typeof element['type'] === 'string' ? element['type'] : ''
    const rawText = typeof element['text'] === 'string' ? element['text'] : ''
    return `${id}:${type}:${rawText}`
  })
  return `${parts.join('|')}#${parts.length}`
}

/** Whether a value is a non-array object usable as a keyed record. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Read one scene payload out of a parsed response body.
 * @param body - parsed `/scene/current` response JSON.
 * @returns the payload when `appState` is a record, otherwise `null`; absent members stay absent.
 */
export function asScenePayload(body: Record<string, unknown>): ScenePayload | null {
  const elements = body['elements']
  const appState = body['appState']
  if (!isRecord(appState)) return null
  const files = body['files']
  return {
    appState,
    ...Array.isArray(elements) ? { elements } : {},
    ...isRecord(files) ? { files } : {},
  }
}

/**
 * Collect the embedded image files a scene carries. A scene stores them keyed by
 * file id; Excalidraw's `addFiles` takes the values.
 * @param files - the scene's `files` record, when present.
 * @returns the binary files Excalidraw can render.
 */
export function binaryFilesOf(files: unknown): BinaryFileData[] {
  if (typeof files !== 'object' || files === null) return []
  return Object.values(files as Record<string, unknown>)
    .filter((file): file is BinaryFileData => typeof file === 'object' && file !== null)
}

/**
 * Render the Excalidraw canvas, embedded directly.
 * @param props - composed slot props.
 * @returns the panel element tree.
 */
export function ExcalidrawPanel({ useSession, useSessions, useWorkspaces, useTheme, t }: ExcalidrawPanelProps) {
  const sessionId = useSession?.(s => s.sessionId)
  // Hook calls stay unconditional: `useSessions` runs on every render so the
  // hook positions after it do not depend on which seat mounted the panel.
  const sessions = useSessions(s => s)
  const workspaceItems = useWorkspaces(s => s.items)
  const cwd = useSession === undefined
    ? viewedWorkspacePathOf(sessions, workspaceItems)
    : workspacePathOf(sessionId, workspaceItems)
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const [apiReady, setApiReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadedTarget = useRef<string | null>(null)
  const saveTimer = useRef<number | null>(null)
  const [drawing, setDrawing] = useState(DEFAULT_DRAWING_ID)
  /** Loaded workspace/drawing pair; a new pair reloads the canvas. */
  const target = cwd === undefined ? null : `${cwd}\u0000${drawing}`
  const [drawings, setDrawings] = useState<DrawingOption[]>([{ id: DEFAULT_DRAWING_ID, elementCount: 0 }])
  const scheme = useTheme(snapshot => snapshot.active.colorScheme)
  const theme = scheme === 'dark' ? 'dark' : 'light'
  // Fingerprint of the scene currently applied to the canvas. Updated on every
  // apply (initial load, model-driven reload) and after every self-save, so the
  // poll loop can detect a model-written scene change without reloading the
  // canvas's own edits.
  const lastAppliedFingerprint = useRef<string | null>(null)

  // Apply one loaded scene to the canvas, including its embedded image files.
  const applyScene = useCallback((api: ExcalidrawImperativeAPI, scene: ScenePayload): void => {
    const files = binaryFilesOf(scene.files)
    if (files.length > 0) api.addFiles(files)
    api.updateScene({
      elements: scene.elements as never,
      appState: sanitizeAppState(scene.appState) as never,
    })
  }, [])

  // Load one drawing once the imperative API is ready.
  const loadScene = useCallback((api: ExcalidrawImperativeAPI, drawingId: string): void => {
    /* v8 ignore next -- the canvas mounts only under a resolved workspace, so every load carries cwd */
    if (cwd === undefined) return
    fetch('/scene/current', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cwd, drawing: drawingId }),
    })
      .then(async (response) => {
        if (response.status === 404) return // blank start
        const body = await response.json().catch(() => ({})) as Record<string, unknown>
        if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : `HTTP ${response.status}`)
        const scene = asScenePayload(body)
        if (scene === null) throw new Error('excalidraw panel: /scene/current returned no appState')
        applyScene(api, scene)
        const fingerprint = sceneFingerprint(scene)
        if (fingerprint !== null) lastAppliedFingerprint.current = fingerprint
      })
      .catch((e: unknown) => { setError(e instanceof Error ? e.message : String(e)) })
  }, [applyScene, cwd])

  // Reset the model-change fingerprint when the workspace changes.
  useEffect(() => {
    lastAppliedFingerprint.current = null
  }, [cwd])

  // Load the selected drawing whenever the workspace or the selector changes.
  useEffect(() => {
    const api = apiRef.current
    if (api === null || loadedTarget.current === target) return
    loadedTarget.current = target
    lastAppliedFingerprint.current = null
    loadScene(api, drawing)
  }, [drawing, loadScene, target])

  // Refresh the drawing list of the workspace.
  useEffect(() => {
    if (cwd === undefined) return
    let cancelled = false
    void fetch('/scene/list', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cwd }),
    })
      .then(async response => await response.json() as Record<string, unknown>)
      .then((body) => {
        if (cancelled) return
        const listed = Array.isArray(body['drawings']) ? body['drawings'] as DrawingOption[] : []
        setDrawings([{ id: DEFAULT_DRAWING_ID, elementCount: 0 }, ...listed.filter(entry => entry.id !== DEFAULT_DRAWING_ID)])
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [cwd, drawing])

  const handleApi = useCallback((api: ExcalidrawImperativeAPI): void => {
    apiRef.current = api
    setApiReady(true)
    /* v8 ignore next -- Excalidraw announces its API once on mount, after the workspace resolved */
    if (target !== null && loadedTarget.current !== target) {
      loadedTarget.current = target
      loadScene(api, drawing)
    }
  }, [cwd, drawing, loadScene])

  // Persist change notifications back to the drawing file (debounced). Embedded
  // image files travel with the scene so a later save never drops them.
  const handleChange = useCallback((
    elements: readonly unknown[],
    appState: object,
    files: Record<string, unknown> = {},
  ): void => {
    /* v8 ignore next -- change notifications only reach a canvas mounted under a resolved workspace */
    if (cwd === undefined) return
    const embedded = Object.keys(files).length > 0 ? { files } : {}
    const scene: ScenePayload = {
      elements: [...elements],
      appState: sanitizeAppState(appState),
      ...embedded,
    }
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      setSaving(true)
      fetch('/scene/write', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cwd, drawing, scene: JSON.stringify(scene) }),
      })
        .then(response => response.json())
        .then((body: Record<string, unknown>) => {
          if (body['ok'] !== true) throw new Error(typeof body.error === 'string' ? body.error : 'save failed')
          // The file now matches the canvas; remember it so the poll loop does
          // not treat this self-save as a model-driven change.
          const fingerprint = sceneFingerprint(scene)
          /* v8 ignore next -- the saved scene always carries an element array, so its fingerprint exists */
          if (fingerprint !== null) lastAppliedFingerprint.current = fingerprint
        })
        .catch((e: unknown) => { setError(e instanceof Error ? e.message : String(e)) })
        .finally(() => { setSaving(false) })
    }, 800)
  }, [cwd, drawing])

  // Poll the scene file: when the model draws via excalidraw_draw (or rewrites
  // the scene), the fingerprint changes and the canvas reloads it live, so
  // model-created content appears without leaving and re-entering the tab.
  useEffect(() => {
    if (cwd === undefined) return
    let cancelled = false
    /** Reload the scene file into the canvas when its fingerprint changed. */
    const applyChangedScene = async (api: ExcalidrawImperativeAPI): Promise<void> => {
      const response = await fetch('/scene/current', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cwd }),
      })
      if (response.status === 404) return
      const body = await response.json().catch(() => ({})) as Record<string, unknown>
      if (!response.ok) return
      const scene = asScenePayload(body)
      if (scene === null) return
      const fingerprint = sceneFingerprint(scene)
      if (fingerprint === null || fingerprint === lastAppliedFingerprint.current) return
      // A different scene landed on disk (model drew) — apply it.
      applyScene(api, scene)
      lastAppliedFingerprint.current = fingerprint
    }
    const poll = async (): Promise<void> => {
      // The API may not be ready yet on the first tick; skip until it is.
      const api = apiRef.current
      if (cancelled || api === null) return
      try {
        await applyChangedScene(api)
      } catch (_transientFetchFailure) {
        // Transient fetch failure — the next poll retries.
      }
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, 2000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [cwd, drawing])

  const frame = useMemo(() => {
    if (cwd === undefined) return null
    return (
      <Suspense fallback={null}>
        <Excalidraw
          excalidrawAPI={handleApi}
          onChange={handleChange}
          theme={theme}
        />
      </Suspense>
    )
  }, [cwd, handleApi, handleChange, theme])

  const [exporting, setExporting] = useState(false)
  // Export the canvas as a download: PNG raster (viewBackgroundColor as the
  // backdrop) or SVG vector source (no background option).
  const exportCanvas = useCallback(async (format: 'png' | 'svg'): Promise<void> => {
    const api = apiRef.current
    if (api === null) {
      setError(t('excalidraw.canvasNotReady'))
      return
    }
    /* v8 ignore next -- the button is disabled whenever an export is already running */
    if (exporting) return
    setExporting(true)
    setError(null)
    try {
      const elements = api.getSceneElements()
      const appState = api.getAppState() as Record<string, unknown>
      /* oxlint-disable typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-argument --
       * excalidraw's appState is a loose record by design */
      const excalidraw = await import('@excalidraw/excalidraw')
      let blob: Blob
      if (format === 'png') {
        const viewBackgroundColor = appState['viewBackgroundColor']
        const background = typeof viewBackgroundColor === 'string' ? viewBackgroundColor : '#ffffff'
        blob = await excalidraw.exportToBlob({
          elements,
          appState: appState as never,
          files: api.getFiles() as never,
          mimeType: 'image/png',
          background,
        })
      } else {
        const svg = await excalidraw.exportToSvg({
          elements,
          appState: appState as never,
          files: api.getFiles() as never,
          exportPadding: 10,
        })
        blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' })
      }
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const name = typeof api.getName() === 'string' && api.getName().length > 0 ? api.getName() : 'canvas'
      anchor.href = url
      anchor.download = `${name}.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => { URL.revokeObjectURL(url) }, 2000)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setExporting(false)
    }
  }, [exporting])

  return (
    <div className={css.view} data-ui-polish-excalidraw="">
      <div className={css.toolbar}>
        <span className={css.title}>{t('excalidraw.title')}</span>
        {cwd !== undefined && <span className={css.cwd}>{cwd}</span>}
        {cwd !== undefined && (
          <select
            className={css.drawing}
            aria-label={t('excalidraw.drawing')}
            value={drawing}
            onChange={(event) => { setDrawing(event.target.value) }}
          >
            {drawings.map(option => (
              <option key={option.id} value={option.id}>{option.id}</option>
            ))}
          </select>
        )}
        <span className={css.toolbarActions}>
          {saving && <span className={css.saving}>{t('excalidraw.saving')}</span>}
          <button
            type="button" className={css.export}
            disabled={exporting || !apiReady || cwd === undefined}
            onClick={() => { void exportCanvas('png') }}
          >
            {exporting ? t('excalidraw.exporting') : t('excalidraw.export')}
          </button>
          <button
            type="button" className={css.export}
            disabled={exporting || !apiReady || cwd === undefined}
            onClick={() => { void exportCanvas('svg') }}
          >
            {exporting ? t('excalidraw.exporting') : t('excalidraw.exportSvg')}
          </button>
        </span>
      </div>
      {error !== null && <div className={css.error}>{error}</div>}
      {cwd === undefined
        ? <div className={css.notice}>{t('git.noWorkspace')}</div>
        : <div className={css.canvas}>{frame}</div>}
    </div>
  )
}
