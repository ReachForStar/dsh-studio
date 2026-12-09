/**
 * The paper surface: PDF.js pages with a selectable text layer, persisted
 * highlight overlays, and the floating menu a text selection opens.
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-locale/client'
import { IconTrashOutlineRegular, MenuSurface } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import type {
  PaperAnnotation, PaperRect, PaperTranslateRoute, PaperTranslateTarget,
} from '../types.ts'
import { translateText } from './paper-api.ts'
import { extractPageText } from './pdf/extract.ts'
import { openPdf, type PdfDocument } from './pdf/runtime.ts'
import { renderPdfPage } from './pdf/render.ts'
import { pdfTextRenderer } from './pdf/text.ts'
import { normalizeRects, overlayStyle } from './selection.ts'
import { TranslationCard, type TranslationView } from './TranslationCard.tsx'
import css from './PdfViewer.module.css'

/** Zoom limits and step for the page column. */
const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25

/** One open selection awaiting a menu action. */
interface SelectionState {
  readonly page: number
  readonly rects: readonly PaperRect[]
  readonly text: string
  readonly x: number
  readonly y: number
}

type LoadState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly document: PdfDocument }
  | { readonly kind: 'failed' }

/** Everything the viewer needs from its owning page. */
export interface PdfViewerProps {
  readonly data: Uint8Array<ArrayBuffer>
  readonly annotations: readonly PaperAnnotation[]
  readonly signal: AbortSignal
  readonly t: TranslateNS<'paperReader'>
  /** Language a translation starts in; the card can switch between zh and en. */
  readonly translateTarget: PaperTranslateTarget
  /** Session model route; undefined lets the Host apply its deployment default. */
  readonly translateRoute?: PaperTranslateRoute | undefined
  /** Fill the conversation draft with one question; false when no Session accepts input. */
  readonly ask: (text: string) => boolean
  readonly onCreate: (annotation: PaperAnnotation) => void
  readonly onRemove: (id: string) => void
}

/**
 * Render one paper and its highlights.
 * @param props - bytes, annotations, lifetime, copy, and the selection actions.
 * @returns the page stack and the annotation list.
 */
export function PdfViewer(props: PdfViewerProps): ReactNode {
  const { data, annotations, signal, t, translateTarget, translateRoute, ask, onCreate, onRemove } = props
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' })
  const [zoom, setZoom] = useState(1)
  const [selection, setSelection] = useState<SelectionState>()
  const [active, setActive] = useState<{ readonly annotation: PaperAnnotation; readonly x: number; readonly y: number }>()
  const [translation, setTranslation] = useState<TranslationView>()
  // Source text per page, kept so a target switch re-runs without re-extracting.
  const translationSource = useRef<{ readonly kind: TranslationView['kind']; readonly pages: readonly string[] } | undefined>(undefined)
  const translationLife = useRef<AbortController | undefined>(undefined)

  // A closing viewer must also stop the model call it started.
  useEffect(() => () => { translationLife.current?.abort() }, [])

  useEffect(() => {
    const lifetime = new AbortController()
    const stopped = AbortSignal.any([lifetime.signal, signal])
    setLoad({ kind: 'loading' })
    const session = openPdf(data, stopped, () => {
      if (!stopped.aborted) setLoad({ kind: 'failed' })
    })
    void session.document.then(
      (document) => { if (!stopped.aborted) setLoad({ kind: 'ready', document }) },
      () => { if (!stopped.aborted) setLoad({ kind: 'failed' }) },
    )
    return () => {
      lifetime.abort()
      void session.dispose()
    }
  }, [data, signal])

  const dismiss = useCallback((): void => {
    setSelection(undefined)
    window.getSelection()?.removeAllRanges()
  }, [])

  useEffect(() => {
    const close = (event: Event): void => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-paper-menu]') !== null) return
      setSelection(undefined)
    }
    const closeAnnotation = (event: Event): void => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-paper-annotation-menu]') !== null) return
      setActive(undefined)
    }
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close(event)
        closeAnnotation(event)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('pointerdown', closeAnnotation)
    document.addEventListener('scroll', close, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('pointerdown', closeAnnotation)
      document.removeEventListener('scroll', close, true)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  const onMouseUp = useCallback((): void => {
    const browserSelection = window.getSelection()
    if (browserSelection === null || browserSelection.isCollapsed || browserSelection.rangeCount === 0) return
    const text = browserSelection.toString().trim()
    if (text === '') return
    const range = browserSelection.getRangeAt(0)
    const start = elementOf(range.startContainer)?.closest<HTMLElement>('[data-paper-page]')
    const end = elementOf(range.endContainer)?.closest<HTMLElement>('[data-paper-page]')
    if (start === null || start === undefined || start !== end) return
    const page = Number(start.dataset.paperPage)
    const surface = start.querySelector<HTMLElement>('[data-paper-surface]')
    if (surface === null || !Number.isInteger(page)) return
    const rects = normalizeRects([...range.getClientRects()], surface.getBoundingClientRect())
    if (rects.length === 0) return
    const last = range.getBoundingClientRect()
    setSelection({ page, rects, text, x: last.left, y: last.bottom + 6 })
  }, [])

  /**
   * Translate one kind of source, page by page, appending streamed text.
   * @param kind - selection or document.
   * @param pages - text of each submitted page, in order.
   * @param target - language to translate into.
   */
  const runTranslation = useCallback((
    kind: TranslationView['kind'],
    pages: readonly string[],
    target: PaperTranslateTarget,
  ): void => {
    translationLife.current?.abort()
    const life = new AbortController()
    translationLife.current = life
    translationSource.current = { kind, pages }
    setTranslation({ kind, target, text: '', status: 'streaming', done: 0, total: pages.length })
    void (async () => {
      let complete = ''
      for (const [index, page] of pages.entries()) {
        life.signal.throwIfAborted()
        let pageText = ''
        await translateText({
          text: page,
          target,
          ...translateRoute === undefined ? {} : { route: translateRoute },
        }, life.signal, (delta) => {
          pageText += delta
          const next = complete === '' ? pageText : `${complete}\n\n${pageText}`
          setTranslation(current => current === undefined ? current : { ...current, text: next })
        })
        complete = complete === '' ? pageText : `${complete}\n\n${pageText}`
        setTranslation(current => current === undefined ? current : { ...current, done: index + 1 })
      }
      setTranslation(current => current === undefined ? current : { ...current, status: 'ready' })
    })().catch(() => {
      if (life.signal.aborted) return
      /* v8 ignore next -- a failure after the card closed is unreachable: close aborts the request. */
      setTranslation(current => current === undefined ? current : { ...current, status: 'failed' })
    })
  }, [])

  /** Remove the card and stop whatever is still streaming into it. */
  const closeTranslation = useCallback((): void => {
    translationLife.current?.abort()
    setTranslation(undefined)
  }, [])

  /** Re-run the same source in the other language. */
  const changeTarget = useCallback((target: PaperTranslateTarget): void => {
    const source = translationSource.current
    if (source === undefined || translation?.target === target) return
    runTranslation(source.kind, source.pages, target)
  }, [runTranslation, translation?.target])
  const selectAnnotation = useCallback((annotation: PaperAnnotation, x: number, y: number): void => {
    setActive({ annotation, x, y })
  }, [])
  const translateSelection = useCallback((text: string): void => {
    dismiss()
    runTranslation('selection', [text], translateTarget)
  }, [dismiss, runTranslation, translateTarget])
  const dismissActive = useCallback((): void => { setActive(undefined) }, [])

  if (load.kind === 'failed') {
    return <p className={css.status} role="alert">{t('loadFailed')}</p>
  }
  if (load.kind === 'loading') {
    return <p className={css.status} role="status">{t('loading')}</p>
  }

  /** Extract every page, then translate them; report a page that cannot be read. */
  const translateDocument = (): void => {
    const document = load.document
    void (async () => {
      const pages: string[] = []
      try {
        for (let number = 1; number <= document.numPages; number += 1) {
          pages.push(await extractPageText(await document.getPage(number)))
        }
      } catch {
        if (signal.aborted) return
        setTranslation({
          kind: 'document', target: translateTarget, text: '', status: 'failed',
          done: 0, total: document.numPages,
        })
        return
      }
      // The paper can close while pages are being read; nobody would receive a stream.
      if (signal.aborted) return
      const filled = pages.filter(page => page !== '')
      if (filled.length === 0) {
        translationSource.current = { kind: 'document', pages }
        setTranslation({
          kind: 'document', target: translateTarget, text: '', status: 'empty',
          done: pages.length, total: pages.length,
        })
        return
      }
      runTranslation('document', filled, translateTarget)
    })()
  }

  return (
    <div className={css.viewer} onMouseUp={onMouseUp}>
      <div className={css.toolbar}>
        <button type="button" className={css.toolbarButton} aria-label={t('zoomOut')}
          onClick={() => { setZoom(value => Math.max(MIN_ZOOM, value - ZOOM_STEP)) }}>
          −
        </button>
        <button type="button" className={css.toolbarButton} aria-label={t('zoomReset')}
          onClick={() => { setZoom(1) }}>
          {t('zoomValue', { percent: Math.round(zoom * 100) })}
        </button>
        <button type="button" className={css.toolbarButton} aria-label={t('zoomIn')}
          onClick={() => { setZoom(value => Math.min(MAX_ZOOM, value + ZOOM_STEP)) }}>
          +
        </button>
        <button type="button" className={css.toolbarButton} onClick={translateDocument}
          disabled={translation?.kind === 'document' && translation.status === 'streaming'}>
          {t('translateDocument')}
        </button>
      </div>
      <div className={css.body}>
        <div className={css.pages} style={{ zoom }}>
          {Array.from({ length: load.document.numPages }, (_, index) => (
            <PdfPage key={index} document={load.document} page={index + 1} signal={signal} t={t} zoom={zoom}
              annotations={annotations.filter(annotation => annotation.page === index + 1)}
              onSelectAnnotation={selectAnnotation} />
          ))}
        </div>
        <section className={css.notes} aria-label={t('annotations')}>
          <h3 className={css.notesTitle}>{t('annotations')}</h3>
          {annotations.length === 0
            ? <p className={css.notesEmpty}>{t('noAnnotations')}</p>
            : <ul className={css.noteList}>
              {annotations.map(annotation => (
                <li key={annotation.id} className={css.note}>
                  <span className={css.notePage}>{t('pageLabel', { page: annotation.page })}</span>
                  <p className={css.noteQuote}>{annotation.text}</p>
                  {annotation.note === undefined
                    ? undefined
                    : <p className={css.noteBody}><span className={css.noteLabel}>{t('noteLabel')}:</span> {annotation.note}</p>}
                  <button type="button" className={css.noteRemove} aria-label={t('removeAnnotation')}
                    onClick={() => { onRemove(annotation.id) }}>
                    <IconTrashOutlineRegular />
                  </button>
                </li>
              ))}
            </ul>}
        </section>
      </div>
      {selection === undefined
        ? undefined
        : <SelectionMenu selection={selection} t={t} ask={ask} onCreate={onCreate} onDismiss={dismiss}
          onTranslate={translateSelection} />}
      {active === undefined
        ? undefined
        : <AnnotationMenu annotation={active.annotation} x={active.x} y={active.y} t={t}
          onRemove={onRemove} onDismiss={dismissActive} />}
      {translation === undefined
        ? undefined
        : <TranslationCard view={translation} t={t} onTarget={changeTarget} onClose={closeTranslation} />}
    </div>
  )
}

/** The menu a clicked highlight opens: its note, and removal. */
function AnnotationMenu(props: {
  readonly annotation: PaperAnnotation
  readonly x: number
  readonly y: number
  readonly t: TranslateNS<'paperReader'>
  readonly onRemove: (id: string) => void
  readonly onDismiss: () => void
}): ReactNode {
  const { annotation, x, y, t, onRemove, onDismiss } = props
  return (
    <MenuSurface className={css.annotationMenu} data-paper-annotation-menu role="menu"
      aria-label={t('annotations')} style={{ left: x, top: y }}>
      <p className={css.annotationQuote}>{annotation.text}</p>
      {annotation.note === undefined
        ? undefined
        : <p className={css.annotationNote}><span className={css.noteLabel}>{t('noteLabel')}:</span> {annotation.note}</p>}
      <div className={css.menuRow}>
        <button type="button" className={css.menuAction} role="menuitem"
          onClick={() => { onDismiss(); onRemove(annotation.id) }}>
          {t('removeAnnotation')}
        </button>
        <button type="button" className={css.menuAction} role="menuitem" onClick={onDismiss}>{t('cancel')}</button>
      </div>
    </MenuSurface>
  )
}

/** The floating menu one selection opens, and the note editor it can become. */
function SelectionMenu(props: {
  readonly selection: SelectionState
  readonly t: TranslateNS<'paperReader'>
  readonly ask: (text: string) => boolean
  readonly onCreate: (annotation: PaperAnnotation) => void
  readonly onDismiss: () => void
  readonly onTranslate: (text: string) => void
}): ReactNode {
  const { selection, t, ask, onCreate, onDismiss, onTranslate } = props
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(false)
  const [askFailed, setAskFailed] = useState(false)

  const highlight = (): void => {
    onCreate(annotationOf(selection, undefined))
    onDismiss()
  }

  const saveNote = (): void => {
    const written = note.trim()
    onCreate(annotationOf(selection, written === '' ? undefined : written))
    onDismiss()
  }

  const askSelection = (): void => {
    if (!ask(selection.text)) {
      setAskFailed(true)
      return
    }
    onDismiss()
  }

  return (
    <MenuSurface className={css.menu} data-paper-menu role="menu" aria-label={t('selectionMenuLabel')}
      style={{ left: selection.x, top: selection.y }}>
      {editing
        ? <div className={css.noteEditor}>
          <textarea className={css.noteInput} value={note} placeholder={t('notePlaceholder')} autoFocus
            onChange={(event) => { setNote(event.target.value) }} />
          <div className={css.menuRow}>
            <button type="button" className={css.menuAction} onClick={saveNote}>{t('saveNote')}</button>
            <button type="button" className={css.menuAction} onClick={onDismiss}>{t('cancel')}</button>
          </div>
        </div>
        : <div className={css.menuRow}>
          <button type="button" className={css.menuAction} role="menuitem" onClick={highlight}>{t('highlight')}</button>
          <button type="button" className={css.menuAction} role="menuitem"
            onClick={() => { setEditing(true) }}>{t('addNote')}</button>
          <button type="button" className={css.menuAction} role="menuitem"
            onClick={() => { onTranslate(selection.text) }}>{t('translateSelection')}</button>
          <button type="button" className={css.menuAction} role="menuitem" onClick={askSelection}>{t('ask')}</button>
        </div>}
      {askFailed ? <p className={css.menuNotice} role="alert">{t('askUnavailable')}</p> : undefined}
    </MenuSurface>
  )
}

/** Build one annotation from the pending selection. */
function annotationOf(selection: SelectionState, note: string | undefined): PaperAnnotation {
  return {
    id: randomUUID(),
    page: selection.page,
    rects: selection.rects,
    text: selection.text,
    createdAt: new Date().toISOString(),
    ...note === undefined ? {} : { note },
  }
}

/** The element a range boundary belongs to, when it has one. */
function elementOf(node: Node): Element | null {
  return node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
}

/** One page: canvas, selectable text overlay, and its persisted highlights. */
function PdfPage(props: {
  readonly document: PdfDocument
  readonly page: number
  readonly signal: AbortSignal
  readonly annotations: readonly PaperAnnotation[]
  readonly t: TranslateNS<'paperReader'>
  readonly zoom: number
  readonly onSelectAnnotation: (annotation: PaperAnnotation, x: number, y: number) => void
}): ReactNode {
  const { document, page, signal, annotations, t, zoom, onSelectAnnotation } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const pageHost = useRef<HTMLDivElement>(null)
  const [requested, setRequested] = useState(page === 1)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  // A click inside a highlight opens its menu; a drag-selection is a text
  // selection, not a highlight click.
  const onSurfaceClick = (event: MouseEvent<HTMLDivElement>): void => {
    const browserSelection = window.getSelection()
    if (browserSelection !== null && !browserSelection.isCollapsed) return
    const surface = event.currentTarget
    const bounds = surface.getBoundingClientRect()
    if (bounds.width === 0 || bounds.height === 0) return
    const x = (event.clientX - bounds.left) / bounds.width
    const y = (event.clientY - bounds.top) / bounds.height
    const hit = annotations.find(annotation => annotation.rects.some(rect =>
      x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height))
    if (hit === undefined) return
    onSelectAnnotation(hit, event.clientX, event.clientY)
  }

  useEffect(() => {
    const host = pageHost.current
    /* v8 ignore next -- the page div ref binds during commit, before effects run. */
    if (host === null) return
    if (typeof IntersectionObserver === 'undefined') {
      setRequested(true)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) setRequested(true)
    }, { rootMargin: '100% 0px' })
    observer.observe(host)
    return () => { observer.disconnect() }
  }, [])

  useEffect(() => {
    const node = canvas.current
    const textHost = text.current
    if (!requested || node === null || textHost === null) return
    const lifetime = new AbortController()
    const renderSignal = AbortSignal.any([lifetime.signal, signal])
    setFailed(false)
    let textTask: ReturnType<ReturnType<typeof pdfTextRenderer>> | undefined
    void renderPdfPage(document, page, node, renderSignal, window.devicePixelRatio * zoom, (pdfPage, viewport) => {
      textTask = pdfTextRenderer(textHost)(pdfPage, viewport)
      return textTask
    }).then(
      () => { if (!renderSignal.aborted) setReady(true) },
      (error: unknown) => {
        if (renderSignal.aborted) return
        console.error(`[paper-reader] page ${String(page)} failed`, error)
        setFailed(true)
      },
    )
    return () => {
      lifetime.abort()
      textTask?.cancel()
    }
  }, [document, page, requested, signal, zoom])

  return (
    <div ref={pageHost} className={css.page} data-paper-page={page}>
      {!ready && <div className={css.placeholder} aria-hidden="true" />}
      {failed && <p className={css.status} role="alert">{t('pageFailed')}</p>}
      <div className={css.surface} data-paper-surface hidden={!ready} onClick={onSurfaceClick}>
        {annotations.flatMap(annotation => annotation.rects.map((rect, index) => (
          // A note is marked by the red underline alone; only a plain highlight
          // paints the yellow band, so the two kinds stay distinguishable.
          <span key={`${annotation.id}-${String(index)}`}
            className={annotation.note === undefined ? css.highlight : css.noteMark}
            style={overlayStyle(rect)} />
        )))}
        <canvas ref={canvas} className={css.canvas} role="img" aria-label={t('pageLabel', { page })} />
        <div ref={text} className={css.text} data-paper-text />
      </div>
    </div>
  )
}
