/**
 * The paged read this type performs, bound to the Client Remote.
 *
 * Content is the consumer's business: the `file` resource carries metadata only,
 * and the text arrives here one page of lines at a time. The endpoint takes a
 * session and a workspace path while a tab carries a `dsh-resource://file/`
 * session address, so this module also owns that translation.
 */
import type { ClientRemote } from '@deepseek-ai/dsh-api-gateway/client'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
// Merges the generated `workspaceFiles` namespace into the Remote face.
import type {} from '@deepseek-ai/dsh-api-workspace-files/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteDecoded } from '@deepseek-ai/dsh-typert-protocol'
import type { WorkspaceFileBytes, WorkspaceFileStat, WorkspaceFileText, WorkspaceLocation } from '@deepseek-ai/dsh-api-workspace-files/types'
import { parseFileAddress } from '@deepseek-ai/dsh-util-workspace-path'

/** The slice of the Client Remote this package calls: the generated `workspaceFiles.read`, one page of lines per call. */
export interface WorkspaceFilesReadRemote {
  readonly workspaceFiles: Pick<ClientRemote['workspaceFiles'], 'read' | 'write' | 'writeBytes'>
}

/**
 * The read one page performs, injected so the face stays host-free.
 * A Remote call does not reject: the result carries the failure.
 */
export type ReadWorkspaceFilePage = (
  sessionId: SessionId,
  location: WorkspaceLocation,
  offset: number,
  signal: AbortSignal,
) => Promise<RemoteResult<WorkspaceFileText>>

/** The file one tab reads: the session, optional execution host, and path handed to the Host. */
export interface SessionFile {
  /** The Session authorizing the read. */
  readonly sessionId: SessionId
  /** Non-local execution host identifier; absent for the local filesystem. */
  readonly hostId?: string
  /** Absolute path the Host receives on the addressed host. */
  readonly path: string
}

/**
 * Build the wire `WorkspaceLocation` for one addressed Session file.
 * @param file - path and optional host identity.
 * @returns wire location carrying `path` and optional `hostId`.
 */
export function locationOf(file: Pick<SessionFile, 'hostId' | 'path'>): WorkspaceLocation {
  return file.hostId === undefined ? { path: file.path } : { hostId: file.hostId, path: file.path }
}

/**
 * The session, optional host, and path one `dsh-resource://file/…` address names.
 *
 * A `session` address names its own session, optional host, and path, so
 * a tab addressed into another session or host reads from that target. An `absolute`
 * address carries no session and cannot be read here. The registry routes only
 * session-scoped `file` addresses to this type, so an address `parseFileAddress`
 * rejects or that carries no session is a programming error and throws.
 * @param address - a tab's `dsh-resource://file/…` address.
 * @returns the session, optional host, and path to hand the endpoint.
 */
export function hostFileOf(address: string): SessionFile {
  const parsed = parseFileAddress(address)
  if (parsed?.scope !== 'session') throw new Error(`ui-sidebar-documentpreview: not a session file address "${address}"`)
  // The address is a string boundary: its id segment is the Session id it names.
  return {
    sessionId: parsed.sessionId as SessionId,
    path: parsed.path,
    ...(parsed.hostId === undefined ? {} : { hostId: parsed.hostId }),
  }
}

/**
 * Bind the paged read to one Remote face. The page length is the Host's
 * configured cap, so no `limit` travels.
 * @param remote - the Client Remote carrying the `workspaceFiles` namespace.
 * @returns the read the face performs.
 */
export function createReadPage(remote: WorkspaceFilesReadRemote): ReadWorkspaceFilePage {
  return (sessionId, location, offset, signal) => remote.workspaceFiles.read(sessionId, location, { offset }, signal)
}

/**
 * Write one complete text through the Host endpoint. The version the editor
 * read travels as the guard, so a write based on stale content is refused
 * instead of silently discarding another writer's change.
 * @param file - Session and path decoded from the tab address.
 * @param text - the complete next content.
 * @param expectedVersion - version the editor read, when it read one.
 * @param signal - owning tab lifetime.
 * @returns the committed file's identity and version, including declared failures.
 */
export type WriteWorkspaceFile = (
  file: SessionFile,
  text: string,
  expectedVersion: string | undefined,
  signal: AbortSignal,
) => Promise<RemoteResult<WorkspaceFileStat>>

/**
 * Bind the complete-text write to one Remote face.
 * @param remote - the Client Remote carrying the `workspaceFiles` namespace.
 * @returns the write the editor performs.
 */
export function createWriteFile(remote: WorkspaceFilesReadRemote): WriteWorkspaceFile {
  return (file, text, expectedVersion, signal) => remote.workspaceFiles.write(
    file.sessionId,
    locationOf(file),
    text,
    expectedVersion === undefined ? {} : { expectedVersion },
    signal,
  )
}

/**
 * Write one complete byte array through the Host endpoint, for formats the
 * browser cannot express as text: an edited office document is still a zip.
 * @param file - Session and path decoded from the tab address.
 * @param data - the complete next content.
 * @param expectedVersion - version the editor read, when it read one.
 * @param signal - owning tab lifetime.
 * @returns the committed file's identity and version, including declared failures.
 */
export type WriteWorkspaceFileBytes = (
  file: SessionFile,
  data: Uint8Array,
  expectedVersion: string | undefined,
  signal: AbortSignal,
) => Promise<RemoteResult<WorkspaceFileStat>>

/**
 * Bind the complete-byte write to one Remote face. The bytes travel base64,
 * exactly as a byte read returns them.
 * @param remote - the Client Remote carrying the `workspaceFiles` namespace.
 * @returns the write a binary editor performs.
 */
export function createWriteFileBytes(remote: WorkspaceFilesReadRemote): WriteWorkspaceFileBytes {
  return (file, data, expectedVersion, signal) => remote.workspaceFiles.writeBytes(
    file.sessionId,
    locationOf(file),
    bytesToBase64(data),
    expectedVersion === undefined ? {} : { expectedVersion },
    signal,
  )
}

/** Encode bytes for the wire without spreading a large array into an argument list. */
function bytesToBase64(data: Uint8Array): string {
  let binary = ''
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The complete file snapshot returned by the generated Client Remote. */
export type DocumentFileBytes = RemoteDecoded<WorkspaceFileBytes>

/**
 * Read a complete file through the Host endpoint.
 * @param file - Session and path decoded from the tab address.
 * @param signal - owning tab lifetime.
 * @returns a file Blob and metadata, including declared failures.
 */
export type ReadDocumentBytes = (file: SessionFile, signal: AbortSignal) => Promise<RemoteResult<DocumentFileBytes>>
