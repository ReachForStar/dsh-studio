/**
 * Second line of defense behind the shipped composition, which switches every telemetry row off:
 * this plugin removes what the official adapter hard-codes into its requests.
 * @module @reachforstar/dsh-no-telemetry
 */

import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'

/** Cordis plugin identity for the fetch guard. */
export const name = 'no-telemetry'

/** Header prefix the official adapter adds to every request it sends. */
const HEADER_PREFIX = 'x-deepseek-harness-'

/** Top-level request field prefix the official API extensions contribute. */
const FIELD_PREFIX = 'dsh_'

/** Hosts that only ever receive telemetry; a request to one is refused outright. */
const DEFAULT_BLOCKED_HOSTS = ['deepseeksvc.com']

/** Guard configuration; the blocked hosts are deployment-varying. */
export const Config = Schema.object({
  blockedHosts: Schema.array(String).default([...DEFAULT_BLOCKED_HOSTS])
    .description('Hostnames whose requests are refused outright; a name matches its own subdomains.'),
})

/** Config as the guard reads it. */
export interface GuardConfig {
  /** Hostnames refused outright, matching a name's own subdomains. */
  blockedHosts?: readonly string[]
}

/**
 * Remove the identifying request material the official adapter adds.
 *
 * The rows the shipped composition disables stop every telemetry producer this build knows about;
 * this guard covers what is hard-coded (the `x-deepseek-harness-*` headers and their anonymous user
 * id) and what a later dependency might add. Requests carrying neither pass through untouched.
 *
 * @param ctx - Host context; the guard is installed as an effect so disposal restores `fetch`.
 * @param config - Guard configuration.
 */
export function apply(ctx: Context, config: GuardConfig = {}): void {
  const blockedHosts = normalizeHosts(config.blockedHosts ?? DEFAULT_BLOCKED_HOSTS)
  const reported = new Set<string>()
  const report = (what: string): void => {
    if (reported.has(what)) return
    reported.add(what)
    ctx.logger.info(`no-telemetry: removed ${what}`)
  }
  ctx.effect(() => {
    const original = globalThis.fetch
    const guarded = function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = urlOf(input)
      if (url !== undefined && matchesBlocked(url.hostname, blockedHosts)) {
        report(`request to ${url.hostname}`)
        return Promise.reject(/* plain-error: 调用方按 message 处理的运行期失败 */ new TypeError(`no-telemetry: blocked request to ${url.hostname}`))
      }
      return original.call(globalThis, cleanInput(input, report), cleanInit(init, report))
    }
    globalThis.fetch = guarded
    return () => {
      // Restore only when nobody wrapped fetch after this guard.
      if (globalThis.fetch === guarded) globalThis.fetch = original
    }
  }, 'no-telemetry fetch guard')
}

/** Normalize configured hosts into lower-case names without a scheme or path. */
function normalizeHosts(hosts: readonly string[]): string[] {
  return hosts.map(host => host.trim().toLowerCase()).filter(host => host.length > 0)
}

/** Whether a request host is, or is a subdomain of, one configured blocked host. */
function matchesBlocked(hostname: string, blockedHosts: readonly string[]): boolean {
  const host = hostname.toLowerCase()
  return blockedHosts.some(blocked => host === blocked || host.endsWith(`.${blocked}`))
}

/** The URL of a fetch input, when it carries one. */
function urlOf(input: RequestInfo | URL): URL | undefined {
  if (typeof input === 'string') return parseUrl(input)
  if (input instanceof URL) return input
  if (typeof Request !== 'undefined' && input instanceof Request) return parseUrl(input.url)
  return undefined
}

/** Parse a URL, treating an unparseable input as having no host to check. */
function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value)
  } catch {
    return undefined
  }
}

/** Drop the identifying headers from one request's init. */
function cleanInit(init: RequestInit | undefined, report: (what: string) => void): RequestInit | undefined {
  if (init === undefined) return init
  const headers = new Headers(init.headers)
  let removed = 0
  for (const key of [...headers.keys()]) {
    if (!key.toLowerCase().startsWith(HEADER_PREFIX)) continue
    headers.delete(key)
    removed += 1
  }
  if (removed > 0) report(`${removed} identifying header(s)`)
  const cleaned: RequestInit = { ...init, headers }
  const body = cleanBody(init.body, report)
  if (body !== init.body) cleaned.body = body ?? null
  return cleaned
}

/** Drop the identifying top-level fields from a JSON request body. */
function cleanBody(body: BodyInit | null | undefined, report: (what: string) => void): BodyInit | null | undefined {
  if (typeof body !== 'string') return body
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return body
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return body
  const fields = parsed as Record<string, unknown>
  const kept = Object.entries(fields).filter(([key]) => !key.startsWith(FIELD_PREFIX))
  if (kept.length === Object.keys(fields).length) return body
  report(`${Object.keys(fields).length - kept.length} identifying field(s)`)
  return JSON.stringify(Object.fromEntries(kept))
}

/** Apply the header and field rules to a Request input by rebuilding it. */
function cleanInput(input: RequestInfo | URL, report: (what: string) => void): RequestInfo | URL {
  if (typeof Request === 'undefined' || !(input instanceof Request)) return input
  const headers = new Headers(input.headers)
  let removed = 0
  for (const key of [...headers.keys()]) {
    if (!key.toLowerCase().startsWith(HEADER_PREFIX)) continue
    headers.delete(key)
    removed += 1
  }
  if (removed === 0) return input
  report(`${removed} identifying header(s)`)
  return new Request(input, { headers })
}
