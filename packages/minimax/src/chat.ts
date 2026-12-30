/** MiniMax 的非流式 Chat Completions 走共享 AI SDK，平台侧只处理参数和业务响应。 */
import {
  ProviderError,
  type AdapterContext,
  type AdapterRequest,
  type AssetRef,
  type ModelDeclaration,
  type SubmitResult,
} from '@modelbay/core'
import { chatCompletion, chatExtras, imageDataUrl, optionsValidator } from '@modelbay/shared'
import { chatTools, validateToolCalls } from './chat-tools'
import { fileReader } from './files'
import { asJson, arr, baseUrl, requestJson, type Json } from './http'
import { sensitive } from './util'

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

/** 参考图 / 人物参考的编码：格式与大小限制按平台要求 */
export function imageData(ctx: AdapterContext, ref: AssetRef, maxMb = 30, mimes = IMAGE_MIMES) {
  const message = `MiniMax 图片格式不支持或超过 ${maxMb} MB`
  return imageDataUrl(fileReader(ctx, '需要宿主注入 files 才能读取图片资产'), ref, {
    notImage: 'MiniMax 参考素材必须是图片',
    accept: (mime) => mimes.includes(mime),
    badMime: message,
    maxBytes: maxMb * 1024 * 1024,
    tooLarge: message,
  })
}

/** 由声明限定可调采样字段。固定参数不发送，关闭思考时才接受声明支持的温度。 */
function chatOptions(input: AdapterRequest<'text.chat'>['input'], spec?: ModelDeclaration): Json {
  const extra = chatExtras(input.extra)
  delete extra.reasoning_split
  if (input.temperature !== undefined) extra.temperature = input.temperature
  const budget = input.maxTokens ?? extra.max_completion_tokens ?? extra.max_tokens
  delete extra.max_tokens
  if (budget !== undefined) extra.max_completion_tokens = budget
  if (
    budget !== undefined &&
    (typeof budget !== 'number' ||
      !Number.isInteger(budget) ||
      budget <= 0 ||
      (spec?.maxOutputTokens !== undefined && budget > spec.maxOutputTokens))
  )
    throw new ProviderError('invalid_input', 'MiniMax 输出长度超出模型支持范围')

  if (spec?.limits?.temperature === false) {
    const properties = asJson(spec.optionsSchema?.properties)
    const off =
      asJson(extra.thinking).type === 'disabled' ||
      (extra.thinking === undefined && extra.reasoning_effort === 'none')
    if (!off || !properties.temperature) delete extra.temperature
    if (off || !properties.top_p) delete extra.top_p
  }
  if (spec?.optionsSchema) {
    const result = optionsValidator(spec.optionsSchema).safeParse(extra)
    if (!result.success)
      throw new ProviderError(
        'invalid_input',
        `${spec.title} 参数无效：${result.error.issues.map((issue) => issue.path.join('.')).join('、')}`,
      )
  }
  return extra
}

export async function chat(
  request: AdapterRequest<'text.chat'>,
  model: string,
  spec: ModelDeclaration | undefined,
  ctx: AdapterContext,
): Promise<SubmitResult> {
  const input = request.input
  const extra = chatOptions(input, spec)
  const tools = chatTools(input, spec)
  const vision = spec?.features?.includes('vision') ?? false
  const maxImages = spec?.limits?.references?.max
  if (maxImages !== undefined) {
    const count = input.messages.reduce(
      (sum, { content }) =>
        sum + (Array.isArray(content) ? content.filter((part) => part.type === 'image').length : 0),
      0,
    )
    if (count > maxImages)
      throw new ProviderError('invalid_input', `MiniMax 对话含历史最多支持 ${maxImages} 张图片`)
  }
  // json_object 只约束输出为 JSON 对象，Schema 仍靠提示词和本地校验。带工具时本轮可能先返回调用，不加约束。
  const jsonObject =
    spec?.limits?.chat?.jsonObject && input.jsonSchema?.type === 'object' && !tools.length
  return chatCompletion({
    ctx,
    model,
    label: 'MiniMax',
    baseURL: baseUrl(ctx) + '/v1',
    stream: false,
    replayReasoning: true,
    structured: 'prompt',
    // 采样参数和 max_completion_tokens 已由 chatOptions 按模型校验，直接写入上游字段。
    input: { messages: input.messages, tools, jsonSchema: input.jsonSchema },
    image: async (ref) => {
      if (!vision) throw new ProviderError('invalid_input', '当前模型不支持图片输入')
      const image = spec?.limits?.media?.image
      return imageData(ctx, ref, image?.maxMB, image?.mime)
    },
    transformRequestBody: ({ messages, tools }) => ({
      ...extra,
      model,
      messages,
      tools,
      ...(input.toolChoice === 'required' ? { tool_choice: 'required' } : {}),
      ...(jsonObject ? { response_format: { type: 'json_object' } } : {}),
      stream: false,
      reasoning_split: true,
    }),
    post: async (body) => {
      const result = await requestJson(ctx, '/v1/chat/completions', body)
      const choice = asJson(arr(result.choices)[0])
      if (
        sensitive(result.input_sensitive) ||
        sensitive(result.output_sensitive) ||
        choice.finish_reason === 'content_filter'
      )
        throw new ProviderError('content_policy', 'MiniMax 内容审核未通过')
      validateToolCalls(choice, tools)
      const message = asJson(choice.message)
      // MiniMax 的提示词模式有时仍返回 Markdown 围栏，清除后交给 Output.object 校验。
      if (input.jsonSchema && typeof message.content === 'string')
        message.content = message.content.replace(/^```(?:json)?\s*|\s*```$/g, '')
      return Response.json(result)
    },
  })
}
