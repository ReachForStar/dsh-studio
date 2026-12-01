/**
 * Typed failures shared by the Excalidraw scene layer and its tools. The codes
 * reach the model through the tool result, so each names the class of failure
 * rather than a single message.
 * @module
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/**
 * Failure codes every Excalidraw tool reports through {@link ExcalidrawToolError}.
 *
 * - `EXCALIDRAW_INVALID_ARGUMENT`: the call cannot produce a usable scene — malformed JSON, an
 *   unsafe path, an invalid drawing id, or a value outside its documented range. The model can fix
 *   the arguments and retry.
 * - `EXCALIDRAW_NO_WORKSPACE`: the calling session owns no workspace, so no scene file can be
 *   located. Retrying from a session inside a workspace resolves it.
 * - `EXCALIDRAW_RENDER_UNAVAILABLE`: SVG/PNG rendering needs a local Chrome/Chromium that is
 *   missing, failing to start, or shutting down.
 */
export const EXCALIDRAW_ERROR_CODES = [
  'EXCALIDRAW_INVALID_ARGUMENT',
  'EXCALIDRAW_NO_WORKSPACE',
  'EXCALIDRAW_RENDER_UNAVAILABLE',
] as const

/** One failure code reported by an Excalidraw tool. */
export type ExcalidrawErrorCode = typeof EXCALIDRAW_ERROR_CODES[number]

/** Typed failure raised by the Excalidraw scene layer; `code` is one of {@link EXCALIDRAW_ERROR_CODES}. */
export class ExcalidrawToolError extends HarnessError {
  override readonly code: ExcalidrawErrorCode

  /**
   * @param message - model-facing refusal naming the failed action and the safe next step.
   * @param code - stable failure code.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: ExcalidrawErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'ExcalidrawToolError'
    this.code = code
  }
}

/**
 * Build the failure raised for unusable arguments.
 * @param message - model-facing refusal.
 * @returns the typed argument failure.
 */
export function argumentError(message: string): ExcalidrawToolError {
  return new ExcalidrawToolError(message, 'EXCALIDRAW_INVALID_ARGUMENT')
}

/**
 * Build the failure raised when the calling session owns no workspace.
 * @param tool - tool name whose workspace lookup failed.
 * @returns the typed workspace failure.
 */
export function workspaceError(tool: string): ExcalidrawToolError {
  return new ExcalidrawToolError(`${tool} requires an owning agent session in a workspace`, 'EXCALIDRAW_NO_WORKSPACE')
}

/**
 * Build the failure raised when the local renderer cannot be used.
 * @param message - model-facing refusal.
 * @param cause - the underlying browser failure, when there is one.
 * @returns the typed renderer failure.
 */
export function rendererError(message: string, cause?: unknown): ExcalidrawToolError {
  return new ExcalidrawToolError(message, 'EXCALIDRAW_RENDER_UNAVAILABLE', cause === undefined ? undefined : { cause })
}
