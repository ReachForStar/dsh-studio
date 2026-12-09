/**
 * The body Word and PowerPoint present: one parse result, a draft per format,
 * and the shared editing chrome.
 *
 * A format supplies what its bytes parsed into, how a draft becomes blocks, and
 * when its drafts differ from the text the file holds; the edit mode, the
 * unsaved state and the save barrier behave the same for both.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import { OfficeEditor, type OfficeBlock } from './OfficeEditor.tsx'
import css from './OfficeEditor.module.css'

/** Editor strings both office dictionaries carry, looked up in the format's own namespace. */
export type OfficeDraftKey = 'edit' | 'stopEdit' | 'save' | 'saving' | 'unsaved' | 'failed' | 'unsupported'

/** A parsed document, or the reason the body shows a line instead of it. */
export type OfficeView<T> =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'ready'; readonly value: T; readonly rebuild: (value: T) => Uint8Array }

/** Props of the shared office body. */
export interface OfficeDraftBodyProps<T> {
  /** What the bytes parsed into, or why there is nothing to show. */
  readonly view: OfficeView<T>
  /** Draft value before a document is read: the format's empty text. */
  readonly empty: T
  /** The blocks the editor shows for a draft. */
  readonly blocks: (drafts: T) => readonly OfficeBlock[]
  /** Whether any draft text differs from the text the file is known to hold. */
  readonly changed: (drafts: T, baseline: T) => boolean
  /** The editor's per-block texts, back in the format's draft value. */
  readonly draft: (texts: readonly (readonly string[])[]) => T
  /** Hand the rebuilt bytes to the pane that owns the tab's version. */
  readonly saveBytes: (bytes: Uint8Array) => void
  /** A write is in flight. */
  readonly saving: boolean
  /** Failure line of the last refused write, already localized by the pane. */
  readonly failure: string | undefined
  /** Lookup bound to this format's dictionary. */
  readonly t: Translate<OfficeDraftKey>
}

/**
 * Present a parsed office document, editable in place.
 * @param props - parse outcome, draft adapters, save barrier, and locale.
 * @returns the document's blocks, editable in place.
 */
export function OfficeDraftBody<T>({
  view, empty, blocks, changed, draft, saveBytes, saving, failure, t,
}: OfficeDraftBodyProps<T>): ReactNode {
  const parsed = view.kind === 'ready' ? view.value : undefined
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState<T>(empty)
  // What the file is known to hold: the parsed text, and after a save the text
  // that was written. Comparing against it — not against the document the tab
  // first read — is what makes a committed save read as saved.
  const [baseline, setBaseline] = useState<T>(empty)
  const onDraft = useCallback((texts: readonly (readonly string[])[]): void => { setDrafts(draft(texts)) }, [draft])
  // The pane owns the write and its status; this editor only has to know that
  // the text it sent is what the file now holds.
  const onSave = useCallback((): void => {
    if (view.kind !== 'ready') return
    saveBytes(view.rebuild(drafts))
    setBaseline(drafts)
  }, [drafts, saveBytes, view])
  // The draft is the parsed document as it stood when it was read; a reloaded
  // document restarts it rather than merging two versions.
  useEffect(() => {
    if (parsed === undefined) return
    setDrafts(parsed)
    setBaseline(parsed)
  }, [parsed])

  if (view.kind === 'unsupported') return <p className={css.error} role="alert">{t('unsupported')}</p>
  if (view.kind === 'failed') return <p className={css.error} role="alert">{t('failed')}</p>

  return (
    <OfficeEditor
      blocks={blocks(drafts)}
      editing={editing}
      onEditing={setEditing}
      onDraft={onDraft}
      dirty={changed(drafts, baseline)}
      saving={saving}
      failure={failure}
      copy={{
        edit: t('edit'), stopEdit: t('stopEdit'), save: t('save'),
        saving: t('saving'), unsaved: t('unsaved'), failed: t('failed'),
      }}
      onSave={onSave}
    />
  )
}
