/** DeepSeek Chat Completions: shared SSE parsing, tools and reasoning replay. */
import {
  ProviderError,
  type AdapterContext,
  type AdapterRequest,
  type AssetRef,
  type ModelDeclaration,
  type SubmitResult,
} from '@modelbay/core'
import {
  asJson,
  chatCompletion,
  imageDataUrl,
  readAsset,
  requireSseDone,
  optionsValidator,
} from '@modelbay/shared'
import { baseUrl, errorInfo, sendRequest } from './http'
import { responsesChat } from './chat-responses'

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

/** Assets are always read through host ports, never by an unrestricted fetch. */
export function imageUrl(ctx: AdapterContext, ref: AssetRef): Promise<string> {
  return imageDataUrl(
    (image) => readAsset(ctx, image, 'DeepSeek 图片输入需要宿主提供 files 或 assets'),
    ref,
    {
      notImage: 'DeepSeek 只接受图片资产',
      accept: (mime) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime),
      badMime: 'DeepSeek 图片须为 PNG、JPEG、WebP 或 GIF',
      tooLarge: 'DeepSeek 图片不能为空',
    },
  )
}

export async function chat(
  request: AdapterRequest<'text.chat'>,
  ctx: AdapterContext,
  model: ModelDeclaration,
): Promise<SubmitResult> {
  const { input } = request
  if (!input.messages.length) invalid('对话至少需要一条消息')
  const extra = { ...input.extra }
  // Model-specific options and ranges belong to the declaration.
  const properties = asJson(model.optionsSchema?.properties)
  for (const key of Object.keys(extra))
    if (!(key in properties)) invalid(`DeepSeek 不支持 extra.${key}`)
  if (model.optionsSchema) {
    const parsed = optionsValidator(model.optionsSchema).safeParse(extra)
    if (!parsed.success) invalid(`DeepSeek 参数不符合模型声明：${parsed.error.message}`)
  }
  if (!model.features?.includes('vision'))
    for (const message of input.messages)
      if (Array.isArray(message.content) && message.content.some((p) => p.type === 'image'))
        invalid('当前 DeepSeek 模型不支持图片输入')
  if (extra.web_history !== undefined)
    invalid('联网多轮历史请使用 native responses 原样回传完整 input 和 output')
  if (
    extra.api === 'responses' ||
    extra.web_search ||
    extra.read_url ||
    extra.title ||
    extra.safety_check
  )
    return responsesChat(request, ctx, model)
  delete extra.api
  delete extra.web_search
  delete extra.read_url
  delete extra.web_history
  if (extra.user !== undefined) {
    extra.user_id = extra.user
    delete extra.user
  }
  return chatCompletion({
    ctx,
    label: 'DeepSeek',
    model: request.model,
    // 声明 `limits.temperature: false` 时，思考模式下不发 temperature（官方不采纳这个参数）；
    // 调用方显式关闭思考（extra.thinking.type 为 disabled）后 temperature 有效，照常透传。
    input: {
      ...input,
      extra,
      ...(model.limits?.temperature === false && asJson(extra.thinking).type !== 'disabled'
        ? { temperature: undefined }
        : {}),
    },
    baseURL: baseUrl(ctx),
    replayReasoning: true,
    structured: 'json_object',
    image: (ref) => imageUrl(ctx, ref),
    streamError: (error) => errorInfo(error, 200, ctx),
    // 在 SDK 写出请求前回填通过声明校验的原生字段（如 reasoning_effort）。
    transformRequestBody: (body) => ({ ...body, ...extra }),
    post: async (body) => {
      const res = await sendRequest(ctx, '/chat/completions', 'POST', body, {
        'Content-Type': 'application/json',
      })
      return requireSseDone(
        res,
        () =>
          new ProviderError('unknown', 'DeepSeek 流式回答未完整结束；请勿自动重新提交', {
            outcome: 'unknown',
            retryable: false,
          }),
      )
    },
  })
}
