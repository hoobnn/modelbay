/**
 * 对话：手写 /v1/chat/completions（不走 AI SDK）。
 * 看图把 AssetRef 经 ctx.files.read 转 data URI；结构化输出把 Schema 写进指令，
 * 返回后剥离代码围栏并用 z.fromJSONSchema 本地校验。
 */
import {
  ProviderError,
  type AdapterContext,
  type AdapterRequest,
  type AssetRef,
  type ModelDeclaration,
  type SubmitResult,
} from '@modelbay/core'
import { chatMessages, imageDataUrl } from '@modelbay/shared'
import { z } from 'zod'
import { chatTools, toolHistory, toolOutput } from './chat-tools'
import { withFiles } from './files'
import { asJson, arr, requestJson, type Json } from './http'
import { sensitive, usage } from './util'

/** extra 里不允许覆盖的请求字段：模型、输入、流式开关、工具和输出格式由适配器决定 */
const RESERVED = new Set([
  'model',
  'messages',
  'stream',
  'stream_options',
  'tools',
  'tool_choice',
  'response_format',
  'reasoning_split',
])

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

/** 参考图 / 人物参考的编码：格式与大小限制按平台要求 */
export function imageData(ctx: AdapterContext, ref: AssetRef, maxMb = 30, mimes = IMAGE_MIMES) {
  const message = `MiniMax 图片格式不支持或超过 ${maxMb} MB`
  return imageDataUrl(withFiles(ctx), ref, {
    notImage: 'MiniMax 参考素材必须是图片',
    accept: (mime) => mimes.includes(mime),
    badMime: message,
    maxBytes: maxMb * 1024 * 1024,
    tooLarge: message,
  })
}

/** 由声明限定可调采样字段。固定参数不发送，关闭思考时才接受声明支持的温度。 */
function chatOptions(input: AdapterRequest<'text.chat'>['input'], spec?: ModelDeclaration): Json {
  const extra: Json = Object.fromEntries(
    Object.entries(input.extra ?? {}).filter(([key]) => !RESERVED.has(key)),
  )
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
    const result = z.fromJSONSchema(spec.optionsSchema).safeParse(extra)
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
  // 未使用平台的严格结构化参数：把 Schema 作为指令发送，返回后仍须校验。
  const structured = Boolean(input.jsonSchema)
  let validator: z.ZodType | null = null
  if (input.jsonSchema) {
    try {
      validator = z.fromJSONSchema(input.jsonSchema as Parameters<typeof z.fromJSONSchema>[0])
    } catch {
      // Schema 用了 zod 不支持的写法时只检查是不是 JSON
    }
  }
  const content = await chatMessages(input.messages, (ref) => {
    if (!vision) throw new ProviderError('invalid_input', '当前模型不支持图片输入')
    const image = spec?.limits?.media?.image
    return imageData(ctx, ref, image?.maxMB, image?.mime)
  })
  const messages = content.map((message, index) => ({
    ...message,
    ...toolHistory(input.messages[index]!, model),
  }))
  if (input.jsonSchema)
    messages.unshift({
      role: 'system',
      content: `Return only valid JSON matching this schema, without Markdown or explanation: ${JSON.stringify(input.jsonSchema)}`,
    })
  const body: Json = {
    ...extra,
    model,
    messages,
    ...(tools.length
      ? {
          tools: tools.map(({ name, description, parameters }) => ({
            type: 'function',
            function: { name, description, parameters },
          })),
        }
      : {}),
    stream: false,
    reasoning_split: true,
  }
  const result = await requestJson(ctx, '/v1/chat/completions', body)
  const choice = asJson(arr(result.choices)[0])
  if (
    sensitive(result.input_sensitive) ||
    sensitive(result.output_sensitive) ||
    choice.finish_reason === 'content_filter'
  )
    throw new ProviderError('content_policy', 'MiniMax 内容审核未通过')
  const text = asJson(choice.message).content
  const output = toolOutput(choice, tools, model)
  if (output)
    return {
      state: 'succeeded',
      outputs: [
        ...(typeof text === 'string' && text ? [{ type: 'text' as const, text }] : []),
        output,
      ],
      usage: usage(result),
    }
  if (typeof text !== 'string' || !text)
    throw new ProviderError('unknown', 'MiniMax 响应缺少文本', { retryable: false })
  let value: unknown
  if (structured) {
    if (choice.finish_reason === 'length')
      throw new ProviderError('unknown', 'MiniMax 结构化输出被截断，请增加输出长度', {
        retryable: false,
      })
    try {
      const parsed: unknown = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''))
      value = validator ? validator.parse(parsed) : parsed
    } catch {
      throw new ProviderError('unknown', 'MiniMax 返回的 JSON 不符合要求，请修改要求或换模型', {
        retryable: false,
      })
    }
  }
  return {
    state: 'succeeded',
    outputs: structured ? [{ type: 'json', value }] : [{ type: 'text', text }],
    usage: usage(result),
  }
}
