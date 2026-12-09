// Excalidraw tool call view: a dedicated card for every scene-editing
// `excalidraw_*` tool that renders an "Open in canvas" button and an inline
// SVG thumbnail of the resulting scene when the result carries one. Switching
// to the canvas tab is user-initiated only (the button), never automatic.

import { useCallback } from 'react'
import { Button, IconInspectOutlineRegular, TextShimmer } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './ExcalidrawToolView.module.css'

/** Full component props: the keyed toolview payload plus the ui-polish locale seat. */
export type ExcalidrawToolViewProps = ToolCallViewProps & PropsLocale<'ui-polish'>

/** The conversation view tab id for the Excalidraw canvas panel. */
const EXCALIDRAW_VIEW = 'excalidraw'

/** Locale keys this card can show as its title. */
type TitleKey =
  | 'excalidraw.drawTitle'
  | 'excalidraw.writeTitle'
  | 'excalidraw.exportTitle'
  | 'excalidraw.importTitle'
  | 'excalidraw.drawingTitle'
  | 'excalidraw.layoutTitle'
  | 'excalidraw.elementTitle'
  | 'excalidraw.imageTitle'
  | 'excalidraw.screenshotTitle'

/** Per-tool card titles; unlisted tools fall back to the generic draw title. */
const TITLE_KEYS: Record<string, TitleKey> = {
  excalidraw_write: 'excalidraw.writeTitle',
  excalidraw_export: 'excalidraw.exportTitle',
  excalidraw_import: 'excalidraw.importTitle',
  excalidraw_create_drawing: 'excalidraw.drawingTitle',
  excalidraw_update_drawing: 'excalidraw.drawingTitle',
  excalidraw_delete_drawing: 'excalidraw.drawingTitle',
  excalidraw_list_drawings: 'excalidraw.drawingTitle',
  excalidraw_layout: 'excalidraw.layoutTitle',
  excalidraw_element_create: 'excalidraw.elementTitle',
  excalidraw_element_update: 'excalidraw.elementTitle',
  excalidraw_element_delete: 'excalidraw.elementTitle',
  excalidraw_add_image: 'excalidraw.imageTitle',
  excalidraw_screenshot: 'excalidraw.screenshotTitle',
}

/** Locale key for the per-tool title, falling back to the generic label. */
function titleKeyOf(toolName: string): TitleKey {
  return TITLE_KEYS[toolName] ?? 'excalidraw.drawTitle'
}

/** Extract the preview SVG string from a tool result's `meta` payload, if present. */
function previewSvgOf(meta: unknown): string | null {
  if (typeof meta !== 'object' || meta === null) return null
  const svg = (meta as Record<string, unknown>)['previewSvg']
  return typeof svg === 'string' ? svg : null
}

/**
  * Build a short argument summary for the running/start card.
  * @param t - the ui-polish dictionary seat.
  * @param toolName - the called Excalidraw tool.
  * @param argsRaw - the call's raw JSON arguments.
  * @returns the localized summary, or an empty string for unparseable drawings.
  */
function argsSummary(t: ExcalidrawToolViewProps['t'], toolName: string, argsRaw: string): string {
  if (toolName === 'excalidraw_write' || toolName === 'excalidraw_update_drawing') {
    return t('excalidraw.argsChars', { count: argsRaw.length })
  }
  try {
    const parsed = JSON.parse(argsRaw) as { elements?: unknown[]; action?: unknown; path?: unknown; drawing?: unknown }
    if (Array.isArray(parsed.elements)) {
      return t('excalidraw.argsShapes', { count: parsed.elements.length })
    }
    if (typeof parsed.action === 'string') return parsed.action
    if (typeof parsed.path === 'string') return parsed.path
    if (typeof parsed.drawing === 'string') return parsed.drawing
    return ''
  } catch {
    return ''
  }
}

/**
 * Render one Excalidraw tool call as a dedicated card with a canvas-tab action
 * and an optional SVG thumbnail. Switching to the canvas tab is user-initiated.
 * @param props - keyed toolview payload plus the ui-polish locale seat.
 * @returns the dedicated Excalidraw tool card.
 */
export function ExcalidrawToolView(props: ExcalidrawToolViewProps) {
  const { phase, block, toolName, openView, t } = props

  const titleKey = titleKeyOf(toolName)
  const previewSvg = phase === 'result' ? previewSvgOf(block.meta) : null
  const openInCanvas = useCallback((): void => { openView?.(EXCALIDRAW_VIEW, '') }, [openView])

  if (phase === 'preparing') {
    return (
      <div className={css.card} data-tool={toolName} data-state="preparing">
        <div className={css.row}>
          <span className={css.leading}><IconInspectOutlineRegular size={14} /></span>
          <TextShimmer active>
            <span className={css.title}>{t(titleKey)}</span>
          </TextShimmer>
        </div>
      </div>
    )
  }

  if (phase === 'start') {
    const summary = argsSummary(t, toolName, block.argsRaw)
    return (
      <div className={css.card} data-tool={toolName} data-state="running">
        <div className={css.row}>
          <span className={css.leading}><IconInspectOutlineRegular size={14} /></span>
          <TextShimmer active>
            <span className={css.title}>{t(titleKey)}</span>
            {summary !== '' && <span className={css.summary}> · {summary}</span>}
          </TextShimmer>
        </div>
        <div className={css.actions}>
          <Button variant="outline" onClick={openInCanvas}>
            {t('excalidraw.openInCanvas')}
          </Button>
        </div>
      </div>
    )
  }

  // phase === 'result'
  const errorSummary = block.isError ? t('excalidraw.toolFailed') : null
  return (
    <div className={css.card} data-tool={toolName} data-state={block.isError ? 'error' : 'ok'}>
      <div className={css.row}>
        <span className={css.leading}><IconInspectOutlineRegular size={14} /></span>
        <span className={css.title}>{t(titleKey)}</span>
        {errorSummary !== null && <span className={`${css.summary} ${css.errorSummary}`}>{errorSummary}</span>}
      </div>
      {previewSvg !== null && (
        <img
          className={css.preview}
          src={`data:image/svg+xml;utf8,${encodeURIComponent(previewSvg)}`}
          alt=""
        />
      )}
      <div className={css.actions}>
        <Button variant="outline" onClick={openInCanvas}>
          {t('excalidraw.openInCanvas')}
        </Button>
      </div>
    </div>
  )
}
