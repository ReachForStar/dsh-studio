/** The states both media bodies show before their element can mount. */
import type { ReactNode } from 'react'
import type { Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import { LoadingIndicator } from './LoadingIndicator.tsx'

/** Copy keys a media body's dictionary carries for its pre-element states. */
export type MediaPreviewKey = 'unsupported' | 'loading' | 'failed'

/** Bytes whose Blob URL was made. */
export interface MediaPreviewReady<TMediaType extends string> {
  readonly kind: 'ready'
  readonly data: Uint8Array<ArrayBuffer>
  readonly mediaType: TMediaType
  readonly url: string
}

/** A refused Blob allocation for those bytes. */
export interface MediaPreviewRefused<TMediaType extends string> {
  readonly kind: 'failed'
  readonly data: Uint8Array<ArrayBuffer>
  readonly mediaType: TMediaType
}

/** The URL attempt made over the bytes a media body currently holds. */
export type MediaPreviewSource<TMediaType extends string = string> =
  | MediaPreviewReady<TMediaType>
  | MediaPreviewRefused<TMediaType>

/** The ready attempt of a body's own source union, with the fields its element needs. */
type ReadyOf<TSource extends MediaPreviewSource> = Extract<TSource, { readonly kind: 'ready' }>

/** Props of the shared media guard. */
export interface MediaPreviewProps<TSource extends MediaPreviewSource> {
  /** Bytes the body holds; absent when the tab shows text. */
  readonly data: Uint8Array<ArrayBuffer> | undefined
  /** The media type the resource suffix names. */
  readonly mediaType: string | undefined
  /** The URL attempt for these bytes, once one ran. */
  readonly source: TSource | undefined
  /** Lookup bound to this body's dictionary. */
  readonly t: Translate<MediaPreviewKey>
  /** Status line class of this body's own stylesheet; a CSS Modules lookup may be absent. */
  readonly className: string | undefined
}

/** What a media body shows: a notice, or the ready attempt its element renders. */
export type MediaPreviewOutcome<TSource extends MediaPreviewSource> =
  | { readonly kind: 'notice'; readonly node: ReactNode }
  | { readonly kind: 'ready'; readonly source: ReadyOf<TSource> }

/**
 * Classify a media body's bytes before its element can mount: missing bytes or an
 * unregistered suffix, a Blob URL still being made for these bytes, and a refused
 * allocation. A URL made for an older byte array is pending, not a failure, because
 * it says nothing about the bytes now shown.
 * @param props - bytes, resolved media type, URL attempt, dictionary, and status class.
 * @returns the notice to show, or the ready attempt the body renders.
 */
export function mediaPreview<TSource extends MediaPreviewSource>({
  data, mediaType, source, t, className,
}: MediaPreviewProps<TSource>): MediaPreviewOutcome<TSource> {
  if (data === undefined || mediaType === undefined) {
    return { kind: 'notice', node: <p className={className} role="alert">{t('unsupported')}</p> }
  }
  if (source === undefined || source.data !== data || source.mediaType !== mediaType) {
    return { kind: 'notice', node: <LoadingIndicator label={t('loading')} /> }
  }
  if (!isReadyMedia(source)) return { kind: 'notice', node: <p className={className} role="alert">{t('failed')}</p> }
  return { kind: 'ready', source }
}

/** Whether the attempt settled into a made URL. */
function isReadyMedia<TSource extends MediaPreviewSource>(source: TSource): source is ReadyOf<TSource> {
  return source.kind === 'ready'
}
