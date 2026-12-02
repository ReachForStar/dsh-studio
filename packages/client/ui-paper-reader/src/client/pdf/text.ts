/** PDF.js's viewer owns selection boundaries and copy normalization; the overlay follows its canvas. */
// The official viewer resolves its version-matched engine through pdfjsLib.
import 'pdfjs-dist'
import { TextLayerBuilder } from 'pdfjs-dist/web/pdf_viewer.mjs'
import type { PDFPageProxy, PageViewport } from 'pdfjs-dist'

/** Optional DOM text rendering that shares the canvas page's cleanup barrier. */
export type RenderPdfText = (page: PDFPageProxy, viewport: PageViewport) => {
  readonly promise: Promise<void>
  cancel(): void
}

// 文本层与 ui-sidebar-documentpreview 的同源实现必须各持一份：跨包源码共享被客户端 bundle 纯性门禁拒绝。
/* jscpd:ignore-start */
/**
 * Create a selectable overlay in a component-owned host.
 * @param host - absolute overlay matching the displayed canvas dimensions.
 * @returns renderer that attaches the layer to `host` once its text is laid out, before its promise resolves;
 *   a cancelled layer is never attached, and cancellation also releases its resize observer and DOM.
 */
export function pdfTextRenderer(host: HTMLDivElement): RenderPdfText {
  return (page, viewport) => {
    let cancelled = false
    // PDF.js measures each text item against document styles; spans appended to a detached layer do not invalidate them.
    const layer = new TextLayerBuilder({ pdfPage: page, onAppend: () => {
      // A cancellation after the text finishes but before this callback cannot stop the builder's continuation.
      if (cancelled) layer.cancel()
      else host.append(container)
    } })
    const container = layer.div
    container.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit))
    container.style.setProperty('--scale-round-x', '1px')
    container.style.setProperty('--scale-round-y', '1px')
    const resize = (): void => {
      // Width fitting must compose with the viewer's page rotation and translation.
      container.style.scale = String(host.getBoundingClientRect().width / viewport.width)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    return {
      // PDF.js 6 declares images as required, but its viewer also renders text-only layers without it.
      promise: layer.render({ viewport } as Parameters<TextLayerBuilder['render']>[0]),
      cancel() {
        cancelled = true
        observer.disconnect()
        // Also releases the builder's shared selection listener after the last page leaves.
        layer.cancel()
        container.remove()
      },
    }
  }
}
/* jscpd:ignore-end */
