/**
 * text.chat 的两条实现：官方渠道走 `/responses`（Vercel AI SDK 的 Responses 语义，
 * 加密思考续传 + 终包完整性校验），兼容渠道走共享 Chat Completions（流式 + [DONE]）。
 * 两者都经 `@modelbay/shared` 的 `chatCompletion`：消息转换、结构化输出校验、
 * 流式读取与用量归一化在 shared，鉴权 / 端点 / 错误归类由这里注入。
 */
import {
  ProviderError,
  type AdapterContext,
  type CapabilityInput,
  type ProviderErrorCode,
  type ModelDeclaration,
  resolveModel,
  type SubmitResult,
} from '@modelbay/core'
import { all } from './models/index'
import { validateOptions } from './options'
import { imageDataUrl } from './media'
import {
  bearerJsonHeaders,
  chatCompletion,
  redactSecrets,
  requireSseDone,
  asJson,
  readJson,
  send,
  withRetry,
  type TransportMessages,
} from '@modelbay/shared'

/** 官方渠道的固定前缀；兼容渠道的 Base URL 由宿主配置提供。 */
export const OPENAI_BASE = 'https://api.openai.com/v1'

/** 官方渠道的错误归类：quota / auth / content_policy 之外按状态码走通用链。 */
export function classifyOpenAI(_status: number, code: string): ProviderErrorCode | undefined {
  if (/quota|billing|insufficient/.test(code)) return 'quota'
  if (/content_policy|safety|moderation/.test(code)) return 'content_policy'
  return undefined
}

function chatStatus(status: number): ProviderErrorCode {
  if (status === 429) return 'rate_limit'
  if (status === 408 || status === 504) return 'timeout'
  if (status >= 500) return 'unavailable'
  return status >= 400 ? 'invalid_input' : 'unknown'
}

type ChatCall = ResponsesChatCall | CompatibleChatCall

/** 官方额度错误可覆盖 403。兼容渠道先看鉴权状态，还接受根节点的错误字段。 */
function chatError(
  call: ChatCall,
  status: number,
  value: unknown,
  channel: 'openai' | 'compatible',
): ProviderError {
  const root = asJson(value)
  const error = asJson(root.error)
  const compatible = channel === 'compatible'
  const rawCode = String(error.code ?? (compatible ? root.code : error.type) ?? '')
  const code = rawCode.toLowerCase()
  const detail = error.message ?? (compatible ? root.message : undefined)
  const secrets = [call.apiKey, call.apiKey.trim()]
  const message = redactSecrets(String(detail ?? `${call.label} HTTP ${status}`), secrets)
  const auth = status === 401 || status === 403
  let category: ProviderErrorCode | undefined
  if (compatible) {
    if (auth) category = 'auth'
    else if (/quota|insufficient|balance/.test(code)) category = 'quota'
    else if (/content|safety|policy/.test(code)) category = 'content_policy'
  } else {
    category = classifyOpenAI(status, code)
    if (auth && category !== 'quota') category = 'auth'
  }
  const cause = compatible
    ? undefined
    : { status, code: redactSecrets(rawCode, secrets).toLowerCase(), message }
  return withRetry(
    new ProviderError(category ?? chatStatus(status), message, { cause }),
    'POST',
    status,
  )
}

export interface ResponsesChatCall {
  ctx: AdapterContext
  /** 渠道内的模型 ID（已按声明解析）。 */
  model: string
  apiKey: string
  label: string
  input: CapabilityInput<'text.chat'>
  messages: TransportMessages
  /** 声明 `limits.temperature: false` 时不发送节点默认温度。 */
  temperatureDisabled?: boolean
  declaration?: ModelDeclaration
}

/**
 * 官方渠道 text.chat：`/responses` + `store: false` +
 * `include: ['reasoning.encrypted_content']`（无状态工具循环的加密思考续传）。
 */
export async function responsesChat(call: ResponsesChatCall): Promise<SubmitResult> {
  const extra = asJson(call.input.extra)
  const declaration = call.declaration ?? resolveModel(all, call.model)?.declaration
  for (const key of ['reasoning', 'text']) {
    if (
      extra[key] !== undefined &&
      (extra[key] === null || typeof extra[key] !== 'object' || Array.isArray(extra[key]))
    )
      throw new ProviderError('invalid_input', `${key} 必须是对象`)
  }
  if (
    extra.include !== undefined &&
    (!Array.isArray(extra.include) || extra.include.some((value) => typeof value !== 'string'))
  )
    throw new ProviderError('invalid_input', 'include 必须是字符串数组')
  const reasoning = asJson(extra.reasoning)
  validateOptions(declaration, {
    ...extra,
    ...(reasoning.effort !== undefined ? { reasoning_effort: reasoning.effort } : {}),
    ...(reasoning.mode !== undefined ? { reasoning_mode: reasoning.mode } : {}),
    ...(reasoning.context !== undefined ? { reasoning_context: reasoning.context } : {}),
    ...(reasoning.summary !== undefined ? { reasoning_summary: reasoning.summary } : {}),
    ...(asJson(extra.text).verbosity !== undefined
      ? { verbosity: asJson(extra.text).verbosity }
      : {}),
  })
  if (extra.background === true || asJson(extra.prompt_cache_options).prewarm === true)
    throw new ProviderError(
      'invalid_input',
      '后台生成与缓存预热请使用 native raw-request，以保留完整响应状态',
    )
  if (extra.conversation && extra.previous_response_id)
    throw new ProviderError('invalid_input', 'conversation 与 previous_response_id 不能同时设置')
  // 存储策略和续传字段由平台决定。更换执行器后也会在发出请求前应用。
  const input = {
    ...call.input,
    temperature: call.temperatureDisabled ? undefined : call.input.temperature,
    extra: {
      ...extra,
      store: typeof extra.store === 'boolean' ? extra.store : false,
      include: [
        ...new Set([
          'reasoning.encrypted_content',
          ...(Array.isArray(extra.include) ? extra.include : []),
        ]),
      ],
    },
  }
  return chatCompletion({
    ctx: call.ctx,
    label: call.label,
    baseURL: OPENAI_BASE,
    model: call.model,
    protocol: 'responses',
    input,
    structured: 'json_schema',
    image: (ref) => imageDataUrl(call.ctx, ref, call.label),
    post: (body) =>
      postChat(
        call,
        OPENAI_BASE + '/responses',
        JSON.stringify(responsesBody(asJson(JSON.parse(body)), asJson(input.extra))),
        'openai',
      ),
    streamError: (error) => chatError(call, 200, { error }, 'openai'),
  })
}

/** SDK owns messages/tools/stream; native snake_case options are merged without losing them. */
function responsesBody(
  body: Record<string, unknown>,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  const reserved = new Set([
    'model',
    'input',
    'messages',
    'stream',
    'stream_options',
    'tools',
    'tool_choice',
    'response_format',
    'temperature',
    'max_tokens',
    'max_output_tokens',
    'n',
    'baseURL',
    'reasoning_effort',
    'reasoning_mode',
    'reasoning_context',
    'reasoning_summary',
    'verbosity',
    'reasoning',
    'text',
    'include',
  ])
  const result = {
    ...body,
    ...Object.fromEntries(Object.entries(extra).filter(([key]) => !reserved.has(key))),
  }
  const reasoning = {
    ...asJson(body.reasoning),
    ...(extra.reasoning_effort !== undefined ? { effort: extra.reasoning_effort } : {}),
    ...(extra.reasoning_mode !== undefined ? { mode: extra.reasoning_mode } : {}),
    ...(extra.reasoning_context !== undefined ? { context: extra.reasoning_context } : {}),
    ...(extra.reasoning_summary !== undefined ? { summary: extra.reasoning_summary } : {}),
    ...asJson(extra.reasoning),
  }
  if (Object.keys(reasoning).length) result.reasoning = reasoning
  const text = {
    ...asJson(extra.text),
    ...asJson(body.text),
    ...(extra.verbosity !== undefined ? { verbosity: extra.verbosity } : {}),
  }
  // The normalized JSON Schema is authoritative; native text.verbosity remains available.
  if (asJson(extra.text).verbosity !== undefined) text.verbosity = asJson(extra.text).verbosity
  if (Object.keys(text).length) result.text = text
  result.include = [
    ...new Set([
      ...(Array.isArray(body.include) ? body.include : []),
      ...(Array.isArray(extra.include) ? extra.include : []),
    ]),
  ]
  return result
}

async function postChat(
  call: ChatCall,
  url: string,
  body: string,
  channel: 'openai' | 'compatible',
): Promise<Response> {
  const res = await send(
    call.ctx,
    url,
    { method: 'POST', headers: bearerJsonHeaders(call.apiKey), body },
    call.messages,
  )
  if (!res.ok)
    throw chatError(call, res.status, await readJson(call.ctx, res, 'POST', call.messages), channel)
  return res
}

export interface CompatibleChatCall {
  ctx: AdapterContext
  /** 含协议前缀的 Base URL（如 https://gateway.example.com/v1），无尾斜杠。 */
  baseURL: string
  /** 渠道上的真实模型 ID。 */
  model: string
  apiKey: string
  label: string
  input: CapabilityInput<'text.chat'>
  messages: TransportMessages
  /** 宿主声明的结构化档位；`json_schema` 随请求发 Schema，其余只要求 JSON。 */
  structured?: 'json_schema' | 'json_object'
}

function omitBaseURL(extra: Record<string, unknown>): Record<string, unknown> {
  const { baseURL: _baseURL, ...rest } = extra
  return rest
}

/** 兼容渠道 text.chat：流式 Chat Completions，SSE 必须以 [DONE] 结束。 */
export async function compatibleChat(call: CompatibleChatCall): Promise<SubmitResult> {
  return chatCompletion({
    ctx: call.ctx,
    label: call.label,
    baseURL: call.baseURL,
    model: call.model,
    // `baseURL` 是适配器的单次请求覆盖项，不属于上游请求体
    input: call.input.extra ? { ...call.input, extra: omitBaseURL(call.input.extra) } : call.input,
    structured: call.structured === 'json_schema' ? 'json_schema' : 'json_object',
    image: (ref) => imageDataUrl(call.ctx, ref, call.label, 'compatible'),
    streamError: (error) => chatError(call, 200, { error }, 'compatible'),
    post: async (body) => {
      const res = await postChat(call, call.baseURL + '/chat/completions', body, 'compatible')
      return requireSseDone(
        res,
        () =>
          new ProviderError('unknown', `${call.label}回答不完整，未收到 [DONE]；请勿直接重提`, {
            outcome: 'unknown',
          }),
      )
    },
  })
}
