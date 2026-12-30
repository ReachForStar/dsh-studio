/**
 * Decode a Blob payload into bytes for synchronous parsers.
 * The Host's binary read now returns a decoded Blob, while the office parsers
 * consume bytes; decoding is async, so bodies render a loading state meanwhile.
 */
import { useEffect, useState, type DependencyList } from 'react'

/**
 * Decode the Blob a tab currently holds into bytes.
 * @param data - the payload, or bytes an in-process source holds; `undefined` while the tab shows text.
 * @param deps - extra values whose change resets the decode.
 * @returns the bytes, or `undefined` before they are read.
 */
type BlobOrBytes = Blob | Uint8Array<ArrayBuffer> | undefined

export function useBlobBytes(data: BlobOrBytes, deps: DependencyList = []): Uint8Array<ArrayBuffer> | undefined {
  const [bytes, setBytes] = useState<Uint8Array<ArrayBuffer>>()
  useEffect(() => {
    let alive = true
    if (data === undefined) {
      setBytes(undefined)
      return
    }
    // A Host-decoded payload arrives as a Blob; bytes an in-process source
    // holds may come from another realm, so a duck check precedes instanceof.
    const payload = data as Uint8Array
    if (typeof payload.byteLength === 'number' && typeof (data as Blob).arrayBuffer !== 'function') {
      setBytes(payload)
      return
    }
    data.arrayBuffer().then((buffer) => {
      if (alive) setBytes(new Uint8Array(buffer))
    }).catch(() => {
      if (alive) setBytes(undefined)
    })
    return () => { alive = false }
  }, [data, ...deps])
  return bytes
}
