// Fetch plumbing shared by the git and LaTeX panel clients: query encoding,
// JSON payload handling with the route's `error` message, and the NDJSON
// event stream both generation routes speak.

/**
 * Query-encode the workspace into a panel route URL.
 * @param path - route path (e.g. `/git/status`).
 * @param cwd - workspace or repository directory carried as the `cwd` query parameter.
 * @param params - additional query parameters.
 * @returns the URL with the query string attached.
 */
export function panelUrl(path: string, cwd: string, params?: Record<string, string>): string {
  const search = new URLSearchParams({ cwd })
  for (const [key, value] of Object.entries(params ?? {})) search.set(key, value)
  return `${path}?${search.toString()}`
}

/**
 * Fetch one panel GET route and read its JSON payload.
 * @param url - route URL.
 * @param label - panel name prefixed to the fallback HTTP error.
 * @returns the parsed JSON payload.
 * @throws {Error} with the body `error` message when the response is not ok.
 */
export async function panelGet<T>(url: string, label: string): Promise<T> {
  return panelPayload<T>(await fetch(url), label)
}

/**
 * Fetch one panel POST route and read its JSON payload.
 * @param url - route path.
 * @param init - fetch init carrying the JSON body.
 * @param label - panel name prefixed to the fallback HTTP error.
 * @returns the parsed JSON payload.
 * @throws {Error} with the body `error` message when the response is not ok.
 */
export async function panelPost<T>(url: string, init: RequestInit, label: string): Promise<T> {
  return panelPayload<T>(await fetch(url, init), label)
}

/**
 * Read the payload of a panel response, turning a non-ok status into an error.
 * @param response - the fetched response; its body is read once.
 * @param label - panel name prefixed to the fallback HTTP error.
 * @returns the parsed JSON payload.
 * @throws {Error} with the body `error` message when the response is not ok.
 */
async function panelPayload<T>(response: Response, label: string): Promise<T> {
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) throw panelError(payload, response, label)
  return payload as T
}

/**
 * Build the error for a failed panel response from its parsed body.
 * @param payload - the parsed body, empty when it carried no JSON.
 * @param response - the failed response.
 * @param label - panel name prefixed to the fallback HTTP error.
 * @returns the error naming the body `error` message when present.
 */
function panelError(payload: Record<string, unknown>, response: Response, label: string): Error {
  return /* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(typeof payload.error === 'string' ? payload.error : `${label}: HTTP ${response.status}`)
}

/**
 * Assert that a panel route answered with a stream to consume.
 * @param response - the fetched response.
 * @param label - panel name prefixed to the fallback HTTP error.
 * @returns the readable body of an ok response.
 * @throws {Error} with the body `error` message when the route failed.
 */
export async function panelStreamBody(response: Response, label: string): Promise<ReadableStream<Uint8Array>> {
  if (response.ok && response.body !== null) return response.body
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>
  throw panelError(payload, response, label)
}

/**
 * Read one NDJSON text stream: `text` deltas arrive through `onText` in order,
 * and the promise resolves with the full text on `done` or the text collected
 * so far on `stop`.
 * @param body - the streamed response body.
 * @param messages - the message for an `err` event without text and for a stream that closes without a result.
 * @param onText - called with each text delta as it arrives.
 * @returns the generated text.
 * @throws {Error} when the stream reports an error or closes without a result.
 */
export async function readTextStream(
  body: ReadableStream<Uint8Array>,
  messages: { readonly err: string; readonly closed: string },
  onText: (delta: string) => void,
): Promise<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let collected = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      if (line.length === 0) continue
      const event = JSON.parse(line) as { t: string; x?: string; m?: string; e?: string }
      if (event.t === 'text' && typeof event.x === 'string') {
        collected += event.x
        onText(event.x)
      } else if (event.t === 'done') {
        return event.m ?? collected
      } else if (event.t === 'stop') {
        return collected
      } else if (event.t === 'err') {
        throw /* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(event.e ?? messages.err)
      }
    }
  }
  throw /* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(messages.closed)
}
