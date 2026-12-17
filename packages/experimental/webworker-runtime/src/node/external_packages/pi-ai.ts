/**
 * `@earendil-works/pi-ai` stub, including its `/providers/all` and `/api/*.lazy`
 * subpaths. The package is Node-only (no `require`/`browser` conditions, Node
 * builtins plus five cloud SDKs in its transport layer) and `llm-pi-ai` imports it
 * statically at module scope, so the row cannot mount without it.
 *
 * Every symbol `llm-pi-ai` imports by name is present: a missing CommonJS symbol
 * would surface as `undefined` at call time instead of a link error. The row
 * reads the catalog while it activates, so the provider reader returns
 * providers without models and the two model readers return empty collections
 * instead of throwing: this deployment serves no pi-ai model. Everything on a
 * request path is loud.
 */
import { notAvailableError, notImplementedFail } from '../notImplementedFail.ts'

const MODULE = '@earendil-works/pi-ai'

/** Provider construction input read for metadata during activation. */
interface PiAiProviderInput {
  readonly id: string
  readonly name: string
  readonly baseUrl?: string
  readonly auth: unknown
  readonly models?: readonly unknown[]
  readonly api?: unknown
}

/** Provider metadata usable during activation; request paths refuse. */
export interface PiAiProviderStub {
  readonly id: string
  readonly name: string
  readonly baseUrl?: string
  readonly auth: unknown
  getModels(): readonly unknown[]
  getAllModels(): readonly unknown[]
  stream(...args: unknown[]): never
  streamSimple(...args: unknown[]): never
}

/** API binding whose request paths refuse. */
export interface PiAiPendingApi {
  stream(...args: unknown[]): never
  streamSimple(...args: unknown[]): never
}

function refuseApi(method: string): (...args: unknown[]) => never {
  return function refuse(): never {
    throw notAvailableError(MODULE, method)
  }
}

/**
 * Provider factory for activation-time metadata. The returned provider keeps
 * the id, name, endpoint, auth and empty catalog the settings directory reads;
 * every request path refuses because this deployment serves no pi-ai model.
 * @param input - provider fields read by llm-pi-ai activation.
 * @returns an inert provider whose stream paths refuse.
 */
export function createProvider(input: PiAiProviderInput): PiAiProviderStub {
  const models = input.models ?? []
  return {
    id: input.id,
    name: input.name,
    ...input.baseUrl === undefined ? {} : { baseUrl: input.baseUrl },
    auth: input.auth,
    getModels: () => models,
    getAllModels: () => models,
    stream: refuseApi('createProvider.stream'),
    streamSimple: refuseApi('createProvider.streamSimple'),
  }
}

/**
 * API-key auth descriptor `llm-pi-ai` reads while declaring a catalog route.
 * No environment or stored credential is resolved in the worker; a request
 * through it refuses before auth is called.
 * @param name - credential label shown by login UIs.
 * @param envVars - environment variables the Node helper would read.
 * @returns a descriptor with an unconfigured resolver.
 */
export function envApiKeyAuth(name: string, envVars: readonly string[]): {
  readonly name: string
  readonly envVars: readonly string[]
  resolve(): Promise<undefined>
} {
  return { name, envVars, resolve: async () => undefined }
}

/** Model-list factory (unavailable). */
export const createModels = notImplementedFail(MODULE, 'createModels')

/** Thinking-level catalog (unavailable). */
export const getSupportedThinkingLevels = notImplementedFail(MODULE, 'getSupportedThinkingLevels')

/** Context-overflow predicate (unavailable). */
export const isContextOverflow = notImplementedFail(MODULE, 'isContextOverflow')

/** Collection of every builtin provider (unavailable). */
export const builtinModels = notImplementedFail(MODULE, 'builtinModels')

/**
 * Preview provider ids, in catalog order. This fixed subset must use valid
 * installed pi-ai identifiers so the adapter can attach authentication metadata.
 */
const BUILTIN_PROVIDER_IDS: readonly string[] = [
  'amazon-bedrock', 'ant-ling', 'anthropic', 'azure', 'baseten', 'cerebras',
  'cloudflare-ai-gateway', 'cloudflare-workers-ai', 'deepseek', 'fireworks', 'github-copilot',
  'google', 'google-vertex', 'groq', 'huggingface', 'kimi-coding', 'minimax', 'minimax-cn',
  'mistral', 'moonshotai', 'moonshotai-cn', 'nvidia', 'openai', 'openai-codex', 'opencode',
  'opencode-go', 'openrouter', 'qwen-token-plan', 'qwen-token-plan-cn',
  'qwen-token-plan-individual', 'qwen-token-plan-individual-cn', 'together',
  'vercel-ai-gateway', 'xai', 'xiaomi', 'xiaomi-token-plan-ams', 'xiaomi-token-plan-cn',
  'xiaomi-token-plan-sgp', 'zai', 'zai-coding-cn',
]

/**
 * Installed catalog providers, read while `llm-pi-ai` activates. `llm-pi-ai`
 * registers the whole catalog as configurable the moment it mounts and rejects
 * an empty registration, so these carry pi-ai's ids instead of being an empty
 * list. Each has the api-key auth marker the adapter filters on, and no
 * models, so every request path lands on a loud symbol above.
 * @returns one entry per builtin provider.
 */
export function builtinProviders(): unknown[] {
  return BUILTIN_PROVIDER_IDS.map(id => ({
    id,
    name: id,
    auth: { apiKey: { type: 'api-key' } },
    models: [],
  }))
}

/**
 * Models of one installed catalog provider.
 * @returns no models.
 */
export function getBuiltinModels(): unknown[] {
  return []
}

/**
 * Models of every type of one installed catalog provider.
 * @returns no models.
 */
export function getAllBuiltinModels(): unknown[] {
  return []
}

/** Anthropic messages API binding (unavailable). */
export const anthropicMessagesApi = notImplementedFail(MODULE, 'anthropicMessagesApi')

/** Google generative AI binding (unavailable). */
export const googleGenerativeAIApi = notImplementedFail(MODULE, 'googleGenerativeAIApi')

/**
 * OpenAI completions API binding used by provider definitions at module scope.
 * Its request methods refuse when a request reaches them.
 * @returns an API object whose stream paths refuse.
 */
export function openAICompletionsApi(): PiAiPendingApi {
  return {
    stream: refuseApi('openAICompletionsApi.stream'),
    streamSimple: refuseApi('openAICompletionsApi.streamSimple'),
  }
}

/** OpenAI responses API binding (unavailable). */
export const openAIResponsesApi = notImplementedFail(MODULE, 'openAIResponsesApi')

/** Request image token estimator (unavailable). */
export const estimateTextAndImageContentTokens = notImplementedFail(MODULE, 'estimateTextAndImageContentTokens')

/** CommonJS interop marker: the worker loader hands `default` to default imports. */
export const __esModule = true

/** CommonJS default export: the members `require()` hands a caller of this module. */
export default {
  createProvider, createModels, getSupportedThinkingLevels, isContextOverflow, builtinModels, builtinProviders,
  getBuiltinModels, getAllBuiltinModels, anthropicMessagesApi, googleGenerativeAIApi, openAICompletionsApi, openAIResponsesApi,
  estimateTextAndImageContentTokens, envApiKeyAuth,
}
