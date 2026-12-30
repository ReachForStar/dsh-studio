/**
 * The PowerPoint body: a `.pptx`'s slide texts, shown or edited in place.
 *
 * A slide's text leaves are edited as a group, because that is what the save
 * replaces: the shape, position, theme, images and speaker notes of every
 * slide stay as the producer wrote them. Content that is not a complete deck,
 * and a deck that cannot be parsed, each get their own line instead of an
 * empty body.
 */
import { useCallback, useMemo, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DocumentPreviewProps } from '../document/contract.ts'
import { parsePptx } from '../office/pptx.ts'
import { useBlobBytes } from '../blob-bytes.ts'
import { OfficeDraftBody, type OfficeView } from '../office/OfficeDraftBody.tsx'
import type {} from './locales.ts'

/** Standard document props plus the PowerPoint renderer's dictionary. */
export type PptxBodyProps = DocumentPreviewProps & PropsLocale<'sidebarPptx'>

/** No slide text before a deck is read. */
const NO_SLIDES: readonly (readonly string[])[] = []

/**
 * Present a presentation's slides.
 * @param props - document bytes, the tab's save callback, and locale.
 * @returns the slides, editable in place.
 */
export function PptxBody({ content, t, saveBytes, saving, saveFailure }: PptxBodyProps): ReactNode {
  const raw = content.kind === 'bytes' ? content.data : undefined
  const data = useBlobBytes(raw)
  const view = useMemo((): OfficeView<readonly (readonly string[])[]> => {
    if (data === undefined) return { kind: 'unsupported' }
    try {
      const document = parsePptx(data)
      return { kind: 'ready', value: document.slides.map(slide => slide.texts), rebuild: document.rebuild }
    } catch {
      // The copy says a presentation could not be opened; the dependency's
      // message names a zip or XML internal a reader cannot act on.
      return { kind: 'failed' }
    }
  }, [data])
  const blocks = useCallback((drafts: readonly (readonly string[])[]) => drafts.map((lines, index) => ({
    heading: t('slide', { index: index + 1 }), texts: lines,
  })), [t])
  const changed = useCallback((drafts: readonly (readonly string[])[], baseline: readonly (readonly string[])[]) =>
    drafts.some((lines, index) => lines.some((line, textIndex) => line !== baseline[index]?.[textIndex])), [])
  const draft = useCallback((texts: readonly (readonly string[])[]) => texts, [])
  return (
    <OfficeDraftBody
      view={view}
      empty={NO_SLIDES}
      blocks={blocks}
      changed={changed}
      draft={draft}
      saveBytes={saveBytes}
      saving={saving}
      failure={saveFailure}
      t={t}
    />
  )
}
