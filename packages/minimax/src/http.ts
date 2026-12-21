/**
 * MiniMax HTTP transport: fetch, retry rules, redaction and `base_resp` / `error` mapping.
 * Only `ctx.fetch` and `ctx.secret` are used; raw upstream details go into `cause`.
 */
import { ProviderError, type ProviderErrorCode } from '@modelbay/core'
import type { AdapterContext } from '@modelbay/core'
import {
  asJson,
  isJson,
  jsonEvents,
  readText,
  redact,
  send,
  transportError,
  withRetry,
  type Json,
  type Method,
  type TransportMessages,
} from '@modelbay/shared'

export {
  arr,
  asJson,
  isJson,
  readText,
  retryableFor,
  send,
  transportError,
  withRetry,
  type Json,
  type Method,
  type TransportMessages,
} from '@modelbay/shared'

/** 脱敏：已知密钥换成占位符，再把 Bearer / sk- 形态的令牌一并抹掉。 */
export function scrub(text: string, secrets: Array<string | undefined>): string {
  return redact(text, secrets, { mask: '<redacted>', tokens: true })
}

/**
 * 官方把 file_id 定义为 integer（int64）：
 * - 上传响应 file.file_id：type integer / format int64
 *   （2026-11-06 核对：https://platform.minimax.cn/docs/api-reference/file-management-upload）
 * - 复刻请求 file_id、clone_prompt.prompt_audio：type integer / format int64
 *   （2026-11-06 核对：https://platform.minimax.cn/docs/api-reference/voice-cloning-clone）
 * 超过 2^53 的整数 JSON.parse 会丢精度，所以解析前把 16 位以上的 file_id 整数改写成字符串保留原值。
 */
export function quoteLargeInt64(text: string): string {
  return text.replace(/("file_id"\s*:\s*)(\d{16,})/g, '$1"$2"')
}

const INT64_KEYS = new Set(['file_id', 'prompt_audio'])
const INT64_MAX = 9223372036854775807n
const INT64_TOKEN = '__modelbay_int64__'

/** file_id 的合法输入：非负安全整数，或不超过 int64 的纯数字字符串（保留原始精度）。 */
export function normalizeFileId(value: unknown): string | number | undefined {
  if (typeof value === 'number')
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined
  // 前导 0 的数字串（如 '00042'）规范成 '42'，否则写成 JSON 数字时不合法
  if (typeof value === 'string' && /^\d{1,19}$/.test(value) && BigInt(value) <= INT64_MAX)
    return BigInt(value).toString()
  return undefined
}

/** 序列化请求体：file_id / prompt_audio 的数字字符串按 JSON 数字（int64）原样写出，不经过 Number。 */
export function stringifyBody(body: Json): string {
  const text = JSON.stringify(body, (key, value) => {
    const id = INT64_KEYS.has(key) && typeof value === 'string' ? normalizeFileId(value) : undefined
    return id === undefined ? value : `${INT64_TOKEN}${id}`
  })
  return text.replace(new RegExp(`"${INT64_TOKEN}(\\d+)"`, 'g'), '$1')
}

export async function readJson(
  ctx: Pick<AdapterContext, 'signal'>,
  response: Response,
  method: Method,
  messages: TransportMessages,
): Promise<unknown> {
  const text = await readText(ctx, response, method, messages)
  try {
    return JSON.parse(quoteLargeInt64(text))
  } catch {
    return null
  }
}

export const CN_BASE_URL = 'https://api.minimax.cn'
export const GLOBAL_BASE_URL = 'https://api.minimax.io'

/**
 * 地域：宿主给了 `ctx.settings.region` 就以它为准；
 * 没有 settings 的 MCP 场景回退到原来的 `MINIMAX_REGION` / `MINIMAX_BASE_URL`。
 */
export function region(ctx: Pick<AdapterContext, 'settings' | 'secret'>): 'cn' | 'global' {
  const configured = ctx.settings?.region
  if (configured === 'cn' || configured === 'global') return configured
  return ctx.secret('MINIMAX_REGION') === 'global' ? 'global' : 'cn'
}

export function baseUrl(ctx: AdapterContext): string {
  // 宿主显式给了地域就以它为准，不再读环境式覆盖；覆盖只服务没有 settings 的 MCP 场景
  const hostRegion = ctx.settings?.region === 'cn' || ctx.settings?.region === 'global'
  const override = hostRegion ? undefined : ctx.secret('MINIMAX_BASE_URL')?.trim()
  if (override) return override
  return region(ctx) === 'global' ? GLOBAL_BASE_URL : CN_BASE_URL
}

export function apiKey(ctx: AdapterContext): string {
  const value = ctx.secret('MINIMAX_API_KEY')?.trim()
  if (!value) throw new ProviderError('auth', '请填写 MiniMax API Key')
  return value
}

/** Map MiniMax numeric/string codes to core's normalized error codes. */
export function errorCode(code: number | string): ProviderErrorCode {
  if (Number(code) === 410) return 'unavailable'
  if ([401, 403, 1004, 2038, 2049].includes(Number(code)) || /auth|permission/i.test(String(code)))
    return 'auth'
  if ([402, 1008].includes(Number(code)) || /balance|quota/i.test(String(code))) return 'quota'
  if ([429, 1002].includes(Number(code)) || /rate_limit/i.test(String(code))) return 'rate_limit'
  if ([1026, 1027, 1043].includes(Number(code)) || /sensitive|content_policy/i.test(String(code)))
    return 'content_policy'
  if ([408, 504, 1001].includes(Number(code))) return 'timeout'
  if ((Number(code) >= 500 && Number(code) < 600) || [1000, 1013].includes(Number(code)))
    return 'unavailable'
  if ([400, 422, 2013].includes(Number(code)) || /bad_request|invalid/i.test(String(code)))
    return 'invalid_input'
  return 'unknown'
}

/** 不单设 timeout 文案，超时按网络失败 / 取消归类。 */
export function requestMessages(method: Method): TransportMessages {
  return {
    cancelled: 'MiniMax 请求已取消',
    network:
      method === 'GET'
        ? 'MiniMax 网络请求失败'
        : 'MiniMax 网络请求失败；生成提交状态可能未知，请勿自动重试',
  }
}

export interface RequestOptions {
  method?: Method
  /** Raw form upload: Content-Type is left to fetch so it can add the boundary. */
  form?: boolean
  extraHeaders?: Record<string, string>
  /** Query string appended to the path (list endpoints). */
  query?: Record<string, string | number | undefined>
}

/** Send a JSON request (or a FormData upload) and return the parsed business object. */
export async function requestJson(
  ctx: AdapterContext,
  path: string,
  body?: Json | FormData | string,
  opts: RequestOptions = {},
): Promise<Json> {
  const method: Method = opts.method ?? (body === undefined ? 'GET' : 'POST')
  const messages = requestMessages(method)
  const isForm = body instanceof FormData
  const payload =
    isForm || typeof body === 'string' || body === undefined ? body : stringifyBody(body)
  const queryEntries = opts.query
    ? Object.entries(opts.query)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)])
    : []
  const query = queryEntries.length ? `?${new URLSearchParams(queryEntries).toString()}` : ''
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey(ctx)}`,
    ...(isForm || opts.form ? {} : { 'Content-Type': 'application/json' }),
    ...opts.extraHeaders,
  }
  const res = await send(
    ctx,
    `${baseUrl(ctx)}${path}${query}`,
    { method, headers, ...(payload === undefined ? {} : { body: payload }) },
    messages,
  )
  const stream = res.ok && /text\/event-stream/i.test(res.headers.get('content-type') ?? '')
  const parsed = stream
    ? await imageStream(ctx, res.body).catch((cause) => {
        if (cause instanceof ProviderError) throw cause
        throw transportError(ctx, method, cause, messages)
      })
    : await readJson(ctx, res, method, messages)
  if (parsed === null || !isJson(parsed)) {
    const code = res.ok ? 'unknown' : errorCode(res.status)
    throw withRetry(
      new ProviderError(code, `MiniMax 返回无效响应（HTTP ${res.status}）`),
      method,
      res.status,
    )
  }
  const data = parsed
  // 流里的 error 事件带着与非流式一致的 HTTP 状态码
  const status = stream ? Number(asJson(data.error).http_code) || res.status : res.status
  const baseResp = asJson(data.base_resp)
  const statusCode = Number(baseResp.status_code ?? 0)
  const businessError = asJson(data.error)
  if (!res.ok || data.error !== undefined || statusCode !== 0) {
    const rawCode: string | number =
      typeof businessError.type === 'string' && businessError.type
        ? businessError.type
        : statusCode || status
    const message = redact(
      String(businessError.message ?? baseResp.status_msg ?? `HTTP ${status}`),
      [ctx.secret('MINIMAX_API_KEY')?.trim()],
    )
    // OpenAI 风格的错误（/v1/images/*）把 MiniMax 业务码写在 message 末尾的括号里，如「(1026)」
    const trailing = /\((\d{4})\)\s*$/.exec(message)?.[1]
    const normalized =
      [rawCode, trailing, status]
        .filter((code) => code !== undefined)
        .map((code) => errorCode(code!))
        .find((code) => code !== 'unknown') ?? 'unknown'
    throw withRetry(
      new ProviderError(normalized, `MiniMax：${message}`, {
        cause: { status, code: rawCode, message },
      }),
      method,
      status,
    )
  }
  return data
}

/**
 * H3 图片接口 `stream: true` 的 SSE 响应，还原成非流式的响应结构（data 按 image_index 排列）。
 * 流式只为了每 15 秒的 `: keepalive`：服务端最长等 600 秒，而 Node fetch 默认 300 秒收不到响应头就断开。
 * 流必须以 completed 或 error 结束，否则视为中断（已提交且计费状态未知，不能重试）。
 * 2026-11-11 核对：https://platform.minimax.cn/docs/api-reference/image-generation-h3-streaming
 */
async function imageStream(ctx: AdapterContext, stream: Response['body']): Promise<Json> {
  const data: Json[] = []
  const result: Json = { data }
  let finished = false
  for await (const event of jsonEvents(ctx, stream)) {
    if (!event) continue
    const type = String(event.type ?? '')
    const index = Number(event.image_index)
    if (type.endsWith('.partial_succeeded') && Number.isInteger(index) && index >= 0) {
      data[index] = { url: event.url, size: event.size, revised_prompt: event.revised_prompt }
      if (event.output_format !== undefined) result.output_format = event.output_format
    } else if (type.endsWith('.partial_failed') && Number.isInteger(index) && index >= 0) {
      data[index] = { error: { code: event.code, message: event.message } }
    } else if (type.endsWith('.completed') || type === 'error') {
      finished = true
      if (type === 'error') result.error = event.error ?? { message: '图片生成失败' }
      result.usage = event.usage
      result.request_id = event.request_id
    }
  }
  if (!finished)
    throw new ProviderError('unknown', 'MiniMax 图片结果流中断；生成可能已计费，请勿自动重试', {
      retryable: false,
      outcome: 'unknown',
    })
  result.data = data.filter(Boolean)
  return result
}
