/** One real module Worker and PDF.js loading task per opened paper. */
import { getDocument, PDFWorker } from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { createPdfBinaryDataFactory, workerSource } from './assets.ts'

/** The document operations the paper viewer uses. */
export type PdfDocument = Pick<PDFDocumentProxy, 'numPages' | 'getPage'>

/** One in-flight PDF load and its complete cleanup operation. */
export interface PdfSession {
  readonly document: Promise<PdfDocument>
  /**
   * Cancel loading and rendering, destroy the document, and release its worker.
   * @returns cleanup completion without rejection.
   */
  dispose(): Promise<void>
}

const WORKER_READY = 'dsh-paper-pdf-worker-ready'

// Worker 与加载任务与 ui-sidebar-documentpreview 的同源实现必须各持一份：跨包源码共享被客户端 bundle 纯性门禁拒绝。
/* jscpd:ignore-start */
/**
 * Open complete PDF bytes with an explicitly owned Worker. Startup failure never
 * falls back to main-thread parsing, because a silent fallback would freeze the
 * page on a large paper.
 * @param data - complete PDF bytes; the worker receives a copy.
 * @param signal - document lifetime.
 * @param reportFailure - reports a fatal Worker failure, including failures after loading.
 * @returns the pending document and idempotent asynchronous cleanup.
 */
export function openPdf(
  data: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
  reportFailure: (error: Error) => void,
): PdfSession {
  const lifetime = new AbortController()
  const stopped = AbortSignal.any([signal, lifetime.signal])
  const failed = Promise.withResolvers<never>()
  const broken = Promise.withResolvers<undefined>()
  let url: string | undefined
  let worker: Worker | undefined
  let bridge: PDFWorker | undefined
  let loading: ReturnType<typeof getDocument> | undefined
  let closing: Promise<void> | undefined
  let removeReady: (() => void) | undefined

  const workerFailed = (event: Event): void => {
    const error = /* plain-error: 论文库与 PDF 处理失败按 message 展示给读者 */ new Error('paper: PDF worker failed', { cause: event })
    failed.reject(error)
    broken.resolve(undefined)
    try {
      if (!stopped.aborted) reportFailure(error)
    } finally {
      void dispose()
    }
  }
  const aborted = (): void => {
    failed.reject(stopped.reason)
    void dispose()
  }
  stopped.addEventListener('abort', aborted, { once: true })

  const dispose = (): Promise<void> => {
    if (closing !== undefined) return closing
    closing = Promise.resolve().then(async () => {
      try {
        if (loading !== undefined) await Promise.race([loading.destroy(), broken.promise])
      } finally {
        removeReady?.()
        stopped.removeEventListener('abort', aborted)
        bridge?.destroy()
        worker?.removeEventListener('error', workerFailed)
        worker?.removeEventListener('messageerror', workerFailed)
        worker?.terminate()
        if (url !== undefined) URL.revokeObjectURL(url)
      }
    }).catch((error: unknown) => { console.error('[paper-reader] PDF cleanup failed', error) })
    lifetime.abort()
    return closing
  }

  const initialize = async (): Promise<PdfDocument> => {
    stopped.throwIfAborted()
    const BinaryDataFactory = createPdfBinaryDataFactory()
    const bytes = data.slice()
    url = URL.createObjectURL(new Blob([
      workerSource,
      `\nself.postMessage({type:${JSON.stringify(WORKER_READY)}});\n`,
    ], { type: 'text/javascript' }))
    worker = new Worker(url, { type: 'module', name: 'dsh-paper-pdf' })
    worker.addEventListener('error', workerFailed)
    worker.addEventListener('messageerror', workerFailed)
    const started = Promise.withResolvers<undefined>()
    const ready = (event: MessageEvent<unknown>): void => {
      if (typeof event.data !== 'object' || event.data === null || !('type' in event.data)
        || event.data.type !== WORKER_READY) return
      started.resolve(undefined)
    }
    worker.addEventListener('message', ready)
    const port = worker
    removeReady = () => { port.removeEventListener('message', ready) }
    await Promise.race([started.promise, failed.promise])
    removeReady()
    stopped.throwIfAborted()
    bridge = PDFWorker.create({ port })
    loading = getDocument({
      data: bytes,
      worker: bridge,
      BinaryDataFactory,
      cMapPacked: true,
      useWorkerFetch: false,
      enableXfa: false,
      stopAtErrors: true,
    })
    return loading.promise
  }

  const document = Promise.race([initialize(), failed.promise]).catch(async (error: unknown) => {
    await dispose()
    throw error
  })
  return { document, dispose }
}
/* jscpd:ignore-end */
