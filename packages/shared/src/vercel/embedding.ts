import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  ProviderError,
  type EmbeddingExecution,
  type EmbeddingExecutionResult,
} from '@modelbay/core'
import { arr, asJson, isJson } from '../http'
import { jsonTransport, providerError } from './transport'

export async function embed(request: EmbeddingExecution): Promise<EmbeddingExecutionResult> {
  const provider = createOpenAICompatible({ name: 'modelbay', ...jsonTransport(request) })
  try {
    // 保留原始响应里的 index、usage 和 request_id，一次调用不自动分批。
    const result = await provider.embeddingModel(request.model).doEmbed({
      values: request.texts,
      dimensions: request.dimensions,
      providerOptions: { modelbay: { user: request.user } },
      abortSignal: request.signal,
    })
    const body = asJson(result.response?.body)
    const raw = arr(body.data)
    return {
      data: result.embeddings.map((embedding, i) => ({ ...asJson(raw[i]), embedding })),
      usage: isJson(body.usage) ? body.usage : undefined,
      requestId: typeof body.request_id === 'string' ? body.request_id : undefined,
    }
  } catch (cause) {
    throw (
      providerError(cause) ??
      new ProviderError('unknown', '文本向量响应无效，未自动重试', { outcome: 'unknown' })
    )
  }
}
