/**
 * 文本向量化（capability `text.embed`，`POST /embeddings`）。
 *
 * 来源：https://developers.openai.com/api/reference/resources/embeddings/methods/create（2026-12-22 核对）
 * 一次可传的条数写在声明里。返回值保留每条的 index，用来对回输入顺序。
 */
import {
  ProviderError,
  type AdapterContext,
  type ModelDeclaration,
  type SubmitResult,
} from '@modelbay/core'
import { asJson, executeEmbedding, type Json } from '@modelbay/shared'
import { validateOptions } from './options'

export interface EmbedCall {
  ctx: AdapterContext
  baseURL: string
  model: string
  input: Json
  declaration?: ModelDeclaration
  post(body: string): Promise<Json>
}

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

export async function embed(call: EmbedCall): Promise<SubmitResult> {
  const { ctx, model, declaration } = call
  // `input.input` 是 core 归一化输入里的文本列表，`texts` 是 MCP 工具的写法
  const texts = call.input.texts ?? call.input.input
  if (
    !Array.isArray(texts) ||
    !texts.length ||
    texts.some((text) => typeof text !== 'string' || !text)
  )
    invalid('向量化需要非空文本列表 texts')
  const max = declaration?.limits?.embedInputs?.max
  if (max !== undefined && texts.length > max) invalid(`一次最多向量化 ${max} 条文本`)
  const extra = asJson(call.input.extra)
  for (const key of Object.keys(extra))
    if (key !== 'dimensions' && key !== 'user') invalid(`OpenAI 向量化不支持 ${key}`)
  validateOptions(declaration, extra)
  const { data, usage } = await executeEmbedding(ctx, {
    model,
    baseURL: call.baseURL,
    texts: texts as string[],
    dimensions: extra.dimensions as number | undefined,
    user: extra.user as string | undefined,
    signal: ctx.signal,
    post: call.post,
  })
  const tokens = asJson(usage).prompt_tokens
  return {
    state: 'succeeded',
    outputs: [{ type: 'json', value: { model, data, usage } }],
    ...(typeof tokens === 'number' ? { usage: { inputTokens: tokens } } : {}),
  }
}
