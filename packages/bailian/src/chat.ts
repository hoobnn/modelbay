/** 对话：走 OpenAI 兼容端点。 */
import {
  ProviderError,
  type AdapterContext,
  type AdapterRequest,
  type CapabilityInput,
  type SubmitResult,
} from '@modelbay/core'
import { chatCompletion, requireSseDone, optionKeys } from '@modelbay/shared'
import { asJson, arr, baseUrl, remoteError, requestResponse, withRetry } from './http'
import { type Resolved, inlineImage, directMedia } from './media'
import { optionsProblem } from './options'

export async function chat(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved | null,
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'text.chat'>
  const omitted = resolved?.channel.omitOptions ?? []
  for (const field of omitted) {
    const supplied = field
      .split('.')
      .reduce<unknown>((value, key) => asJson(value)[key], input.extra)
    if (supplied !== undefined || (field === 'tool_choice' && input.toolChoice !== undefined))
      throw new ProviderError('invalid_input', `${model} 不支持 ${field}`)
  }
  const { image_detail: detail, ...extra } = input.extra ?? {}
  if (detail !== undefined) {
    const schema = resolved?.declaration.optionsSchema
    if (!optionKeys(schema).includes('image_detail'))
      throw new ProviderError('invalid_input', `${model} 不支持 image_detail`)
    if (optionsProblem(schema, { image_detail: detail }))
      throw new ProviderError('invalid_input', `${model} 的 image_detail 无效`)
    if (
      !input.messages.some(
        (message) =>
          message.role === 'user' &&
          Array.isArray(message.content) &&
          message.content.some((part) => part.type === 'image'),
      )
    )
      throw new ProviderError('invalid_input', 'image_detail 需要图片输入')
  }
  return chatCompletion({
    ctx,
    label: '百炼',
    baseURL: `${baseUrl(ctx)}/compatible-mode/v1`,
    transformRequestBody: (body) => {
      // AI SDK 在带 tools 时会自动填入 tool_choice=auto。
      for (const field of omitted) delete body[field]
      // 兼容接口要求 detail 在每张图片的 image_url 内，不能平铺到请求体。
      if (detail !== undefined) {
        for (const message of arr(body.messages)) {
          for (const part of arr(asJson(message).content)) {
            const item = asJson(part)
            if (item.type === 'image_url') asJson(item.image_url).detail = detail
          }
        }
      }
      return body
    },
    post: async (body) => {
      return requireSseDone(
        await requestResponse(ctx, '/compatible-mode/v1/chat/completions', body),
        () => new ProviderError('unknown', '百炼回答不完整或未收到 [DONE]；请勿自动重新提交'),
      )
    },
    model,
    input: { ...input, extra },
    image: async (ref) => (resolved && directMedia(ref, resolved)) ?? inlineImage(ctx, ref),
    structured: 'json_object',
    // 思考模型（qwen4-max 等）的工具调用多轮要回传 reasoning_content
    replayReasoning: true,
    streamError: (error) => withRetry(remoteError(200, { error }, ctx), 'POST'),
  })
}
