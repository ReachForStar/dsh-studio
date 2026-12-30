/**
 * The Word body: a `.docx`'s paragraphs, shown or edited in place.
 *
 * The parse is memoized on the bytes, so a re-render costs nothing and a
 * reload re-reads. Entering edit mode takes a draft of the parsed paragraphs;
 * saving hands the draft to the tab's binary write, which carries the version
 * the tab holds so a document changed underneath is refused rather than
 * overwritten. Content that is not a complete document, and a document that
 * cannot be parsed, each get their own line instead of an empty body.
 */
import { useCallback, useMemo, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DocumentPreviewProps } from '../document/contract.ts'
import { parseDocx } from '../office/docx.ts'
import { useBlobBytes } from '../blob-bytes.ts'
import { OfficeDraftBody, type OfficeView } from '../office/OfficeDraftBody.tsx'
import type {} from './locales.ts'

/** Standard document props plus the Word renderer's dictionary. */
export type DocxBodyProps = DocumentPreviewProps & PropsLocale<'sidebarDocx'>

/** No paragraph before a document is read. */
const NO_PARAGRAPHS: readonly string[] = []

/**
 * Present a Word document's paragraphs.
 * @param props - document bytes, the tab's save callback, and locale.
 * @returns the paragraphs, editable in place.
 */
export function DocxBody({ content, t, saveBytes, saving, saveFailure }: DocxBodyProps): ReactNode {
  const raw = content.kind === 'bytes' ? content.data : undefined
  const data = useBlobBytes(raw)
  const view = useMemo((): OfficeView<readonly string[]> => {
    if (data === undefined) return { kind: 'unsupported' }
    try {
      const document = parseDocx(data)
      return { kind: 'ready', value: document.paragraphs, rebuild: document.rebuild }
    } catch {
      // The copy says a Word document could not be opened; the dependency's
      // message names a zip or XML internal a reader cannot act on.
      return { kind: 'failed' }
    }
  }, [data])
  const blocks = useCallback((drafts: readonly string[]) => drafts.map((text, index) => ({
    heading: t('paragraph', { index: index + 1 }), texts: [text],
  })), [t])
  const changed = useCallback((drafts: readonly string[], baseline: readonly string[]) =>
    drafts.some((text, index) => text !== baseline[index]), [])
  const draft = useCallback((texts: readonly (readonly string[])[]) => texts.map(lines => lines.join('')), [])
  return (
    <OfficeDraftBody
      view={view}
      empty={NO_PARAGRAPHS}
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
