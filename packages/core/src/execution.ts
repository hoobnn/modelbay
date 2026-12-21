import type { AssetRef } from './assets'
import type { CapabilityInput, ProviderError, ProviderUsage, SubmitResult } from './provider'

type Fields = Record<string, unknown>

/**
 * A request on a channel selected by the platform. The transport accepts one
 * serialized JSON body and supplies the URL, credentials and cancellation signal.
 * It must never be retried, including after a timeout or a lost response.
 */
interface ExecutionRequest<Reply = Response> {
  model: string
  baseURL: string
  signal: AbortSignal
  post(body: string): Promise<Reply>
}

/** A validated conversation, with hooks for platform-specific wire fields. */
export interface ChatExecution extends ExecutionRequest {
  protocol: 'chat-completions' | 'responses'
  label: string
  input: CapabilityInput<'text.chat'>
  structured: 'json_schema' | 'json_object' | 'prompt'
  stream?: boolean
  replayEncrypted?: boolean
  replayReasoning?: boolean
  image(ref: AssetRef): Promise<string>
  onText?(delta: { text: string }): void
  /** Apply native field adjustments before serializing a Chat Completions body. */
  transformRequestBody?(body: Fields): Fields
  /** Pass parsed wire events here to preserve platform-specific continuation data. */
  onStreamChunk?(chunk: unknown): void
  streamError?(error: Fields): ProviderError
}

/** Standard image generation. References have already been resolved by the platform. */
export type ImageExecution = {
  prompt: string
  count: number
  parameters: Fields
} & (
  | (ExecutionRequest & {
      protocol: 'openai-images'
      responseError(status: number, body: unknown): ProviderError
    })
  | (ExecutionRequest<Fields> & {
      protocol: 'seedream'
      references: string[]
    })
)

/** Ordered results, including item-level errors and mixed URL and inline responses. */
export interface ImageExecutionResult {
  images: Array<{
    /** Base64 or raw bytes for inline results. */
    data?: string | Uint8Array
    url?: string
    format?: string
    error?: unknown
  }>
  usage?: ProviderUsage
}

/** Media stays on its original channel, including asset:// and oss:// references. */
export interface VideoMedia {
  type: 'first_frame' | 'last_frame' | 'reference_image' | 'reference_video' | 'reference_audio'
  url: string
}

/** Start one asynchronous task. The platform owns polling and cancellation. */
export interface VideoExecution extends ExecutionRequest<Fields> {
  protocol: 'seedance' | 'wan'
  prompt?: string
  resolution: string
  aspectRatio?: string
  duration?: number
  seed?: number
  audio?: boolean
  media: VideoMedia[]
  parameters: Fields
}

/** Standard text embeddings, retaining the original item indices and request metadata. */
export interface EmbeddingExecution extends ExecutionRequest<Fields> {
  texts: string[]
  dimensions?: number
  user?: string
}

/** Preserve each vector's original index and upstream accounting metadata. */
export interface EmbeddingExecutionResult {
  data: Array<{ embedding: number[]; index?: number }>
  usage?: Fields
  requestId?: string
}

/**
 * Replace one or more operations on a client or adapter context. Omitted methods
 * use the built-in implementation. A failure never selects another executor.
 */
export interface ModelExecutor {
  chat(request: ChatExecution): Promise<Extract<SubmitResult, { state: 'succeeded' }>>
  image(request: ImageExecution): Promise<ImageExecutionResult>
  /**
   * Return the remote ID. A platform can offer its native serializer for unsupported
   * requests. Choose it before posting, as both routes share one submission.
   */
  startVideo(request: VideoExecution, submitNative?: () => Promise<string>): Promise<string>
  embed(request: EmbeddingExecution): Promise<EmbeddingExecutionResult>
  /** Yield one object per SSE event, or null for a malformed event. */
  events(stream: ReadableStream<Uint8Array>): AsyncIterable<Fields | null>
}
