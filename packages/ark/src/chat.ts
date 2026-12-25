/**
 * 方舟 `/chat/completions`：请求构造与响应解析交给 `@modelbay/shared` 的流式对话层
 * （Vercel AI SDK，边生成边回调 `ctx.stream`，流必须以 `[DONE]` 结束）；
 * 这里只提供鉴权 fetch、错误归类、`extra` 白名单与 Agent Plan 的思考续传。
 */
import {
  ProviderError,
  type AdapterContext,
  type CapabilityInput,
  type ChatMessage,
  type ModelDeclaration,
  type ModelLimits,
  type SubmitResult,
} from '@modelbay/core'
import { bearerJsonHeaders, chatCompletion as sharedChat, requireSseDone } from '@modelbay/shared'
import { imageData } from './files'
import {
  asJson,
  errorInfo,
  readJson,
  send,
  withRetry,
  type Json,
  type TransportMessages,
} from './http'
import { responsesChat, usesResponses } from './responses'

/**
 * `input.extra` 在对话里只放行这些平台字段；其余一律报错，不能覆盖模型 / 输入 / 路由。
 * 前四项是通用参数；`prompt_cache_key` 是缓存路由标识。联网搜索 / 续接响应 / 最大工具调用轮次只有
 * Responses API 有，带这些字段的请求改走 `./responses`，不经过这个白名单。
 */
const CHAT_EXTRA = [
  'thinking',
  'top_p',
  'frequency_penalty',
  'presence_penalty',
  'prompt_cache_key',
]

/** 按白名单检查 `extra`，返回副本；出现白名单外的键时抛 invalid_input。 */
export function extraParams(extra: Json | undefined, allowed: string[]): Json {
  for (const key of Object.keys(extra ?? {})) {
    if (!allowed.includes(key))
      throw new ProviderError(
        'invalid_input',
        `火山方舟不支持 extra.${key}；不能覆盖模型、输入或请求路由`,
      )
  }
  return { ...extra }
}

export interface ChatCall {
  ctx: AdapterContext
  /** `/chat/completions` 之前的那一段，如 `https://ark.cn-beijing.volces.com/api/v3` */
  baseURL: string
  /** 请求体里的模型名（套餐为套餐模型名，自定义槽为 Endpoint ID） */
  model: string
  apiKey: string
  label: string
  input: CapabilityInput<'text.chat'>
  /** Agent Plan：保存并回传思考摘要 / 加密续传内容 */
  plan: boolean
  /** 解析出的模型声明；Responses 专属参数按它的 `optionsSchema` 放行 */
  declaration?: ModelDeclaration
  /** 声明的上限叠加所选渠道的覆盖 */
  limits: ModelLimits
}

export async function chatCompletion(call: ChatCall): Promise<SubmitResult> {
  const { ctx, apiKey: key, label } = call
  const input = { ...call.input }
  const { limits } = call
  if (limits.temperature === false) delete input.temperature
  if (limits.topP === false && input.extra) {
    input.extra = { ...input.extra }
    delete input.extra.top_p
  }
  if (!input.messages.length) throw new ProviderError('invalid_input', `对话至少需要一条消息`)
  const messages: TransportMessages = {
    cancelled: `${label}请求已取消`,
    network: `${label}网络请求失败；对话结果可能未知，不会自动重新提交`,
  }
  if (usesResponses(input.extra))
    return responsesChat({
      ctx,
      baseURL: call.baseURL,
      model: call.model,
      apiKey: key,
      label,
      input,
      messages,
      plan: call.plan,
      ...(call.declaration ? { declaration: call.declaration } : {}),
    })
  extraParams(input.extra, CHAT_EXTRA)
  const continuation: NonNullable<ChatMessage['continuation']> = { model: call.model }
  const result = await sharedChat({
    ctx,
    label,
    baseURL: call.baseURL,
    replayReasoning: call.plan,
    replayEncrypted: call.plan,
    // 只在同一次 SDK 解析中累积原始片段。工具调用可能把思考分成多段，必须原样拼接。
    onStreamChunk: call.plan
      ? (chunk) => {
          const choices = asJson(chunk).choices
          const delta = asJson(asJson(Array.isArray(choices) ? choices[0] : undefined).delta)
          if (typeof delta.reasoning_content === 'string')
            continuation.reasoningContent =
              (continuation.reasoningContent ?? '') + delta.reasoning_content
          if (typeof delta.encrypted_content === 'string')
            continuation.encryptedContent =
              (continuation.encryptedContent ?? '') + delta.encrypted_content
          if (
            (continuation.reasoningContent?.length ?? 0) +
              (continuation.encryptedContent?.length ?? 0) >
            256 * 1024
          )
            throw new ProviderError('unknown', '方舟思考续传内容超过预算，未继续调用工具')
        }
      : undefined,
    post: async (body) => {
      const res = await send(
        ctx,
        `${call.baseURL}/chat/completions`,
        {
          method: 'POST',
          headers: bearerJsonHeaders(key),
          body,
        },
        messages,
      )
      if (!res.ok) {
        const data = await readJson(ctx, res, 'POST', messages)
        throw withRetry(errorInfo(asJson(data).error, res.status, label, [key]), 'POST')
      }
      return requireSseDone(
        res,
        () => new ProviderError('unknown', `${label}回答不完整或未收到 [DONE]；请勿自动重新提交`),
        call.plan ? 512 * 1024 : undefined,
      )
    },
    model: call.model,
    input,
    image: (ref) => imageData(ctx, ref),
    structured: 'json_schema',
    streamError: (error) => withRetry(errorInfo(error, 200, label, [key]), 'POST'),
  })
  if (call.plan && (continuation.reasoningContent || continuation.encryptedContent))
    for (const output of result.outputs)
      if (output.type === 'tool_calls') output.continuation = continuation
  return result
}
