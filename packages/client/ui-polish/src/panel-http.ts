/**
 * HTTP plumbing shared by the ui-polish host routes (`/git`, `/latex`,
 * `/scene`): one JSON response writer, one JSON-object body reader, and one
 * terminal error answer, so every panel route reports failures identically.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * Write a JSON response with the given status code.
 * @param res - the server response.
 * @param status - HTTP status code.
 * @param body - value serialized as the response body.
 */
export function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(payload)
}

/**
 * Read a request body as a JSON object.
 * @param req - the incoming request.
 * @param label - panel name prefixed to both rejection messages.
 * @returns the parsed object, empty for an empty body.
 * @throws when the body is not a JSON object.
 */
export function readJsonObject(req: IncomingMessage, label: string): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => { chunks.push(chunk) })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (raw.length === 0) { resolveBody({}); return }
      try {
        const value: unknown = JSON.parse(raw)
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          reject(/* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(`${label}: JSON body must be an object`))
          return
        }
        resolveBody(value as Record<string, unknown>)
      } catch (error) {
        reject(/* plain-error: 面板服务把失败上报给 UI，调用方按 message 展示 */ new Error(`${label}: invalid JSON body: ${String(error)}`))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Answer a request whose route handler threw: the JSON error while the
 * response is still rewritable, otherwise just close the body.
 * @param res - the server response.
 * @param error - the thrown value.
 */
export function respondError(res: ServerResponse, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error)
  if (!res.headersSent) {
    writeJson(res, 500, { error: message })
  } else if (!res.writableEnded) {
    res.end()
  }
}
