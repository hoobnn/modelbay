/** 方舟与 OpenAI 共用的 JSON 请求、错误分类和 GET 重试。 */
import { ProviderError, type AdapterContext, type ProviderErrorCode } from '@modelbay/core'
import {
  asJson,
  isJson,
  readJson,
  redact,
  send,
  withRetry,
  type Json,
  type Method,
  type TransportMessages,
} from './http'

export function redactSecrets(text: string, secrets: Array<string | undefined>): string {
  return redact(text, secrets, { tokens: true })
}

export type ErrorClassifier = (
  status: number,
  code: string,
  signal: string,
) => ProviderErrorCode | undefined

/** 状态码和错误关键字的默认归类，渠道可通过 classify 补充。 */
export function defaultClassify(status: number, signal: string): ProviderErrorCode {
  if (/quota|balance|insufficient|arrears/.test(signal) || status === 402) return 'quota'
  if (/sensitive|content.?policy|content.?filter|risk|moderation/.test(signal))
    return 'content_policy'
  if (
    status === 401 ||
    status === 403 ||
    /authentication|unauthorized|apikey|api_key|modelnotopen|accessdenied/.test(signal)
  )
    return 'auth'
  if (status === 429 || /ratelimit|rate.?limit|bursttoofast/.test(signal)) return 'rate_limit'
  if (status === 408 || status === 504 || /timeout|expired/.test(signal)) return 'timeout'
  if (/cancelled|canceled/.test(signal)) return 'cancelled'
  if (status >= 500 || /serveroverloaded|serviceunavailable/.test(signal)) return 'unavailable'
  if (status >= 400 || /invalidparameter|invalidrequest/.test(signal)) return 'invalid_input'
  return 'unknown'
}

export interface HttpErrorOptions {
  label: string
  status: number
  body: unknown
  method: Method
  secrets: Array<string | undefined>
  classify?: ErrorClassifier
}

/** 在 cause 中保留已脱敏的上游错误码和信息。 */
export function httpError(opts: HttpErrorOptions): ProviderError {
  const { label, status, body, method, secrets, classify } = opts
  const root = asJson(body)
  const error = asJson(root.error ?? root)
  const rawCode = String(error.code ?? error.type ?? root.code ?? '')
  const rawMessage =
    typeof error.message === 'string'
      ? error.message
      : typeof root.message === 'string'
        ? root.message
        : `${label} 请求失败（HTTP ${status}）`
  const message = redactSecrets(rawMessage, secrets)
  const signal = `${rawCode} ${message}`.toLowerCase()
  const code = classify?.(status, rawCode.toLowerCase(), signal) ?? defaultClassify(status, signal)
  const wrapped = new ProviderError(code, message, {
    cause: { status, code: redactSecrets(rawCode, secrets), message },
  })
  return withRetry(wrapped, method, status)
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new ProviderError('cancelled', '请求已取消'))
      },
      { once: true },
    )
  })
}

export interface RequestOptions {
  /** 只向调用方提供成功响应的头，例如图片编辑的 x-request-id。 */
  onHeaders?: (headers: Headers) => void
  ctx: AdapterContext
  url: string
  method: Method
  headers: Record<string, string>
  body?: string
  label: string
  messages: TransportMessages
  secrets: Array<string | undefined>
  classify?: ErrorClassifier
  /** GET 默认重试 2 次；POST 默认 0 次（提交不可重试）。 */
  retries?: number
  /** 重试间隔，默认 0；宿主轮询本身带退避，这里不额外等待。 */
  retryDelayMs?: number
  /** 业务失败状态（如视频任务的 failed）不在此处抛错，交给轮询逻辑处理。 */
  toleratedStatuses?: string[]
}

/** 一次提交或可重试的查询，实际网络请求只使用 ctx.fetch。 */
export async function request(opts: RequestOptions): Promise<Json> {
  const { ctx, url, method, headers, body, label, messages, secrets, classify } = opts
  const retries = opts.retries ?? (method === 'GET' ? 2 : 0)
  const retryDelayMs = opts.retryDelayMs ?? 0
  let attempt = 0
  for (;;) {
    const response = await send(
      ctx,
      url,
      { method, headers, ...(body === undefined ? {} : { body }) },
      messages,
    )
    const value = await readJson(ctx, response, method, messages)
    const root = asJson(value)
    const hasError = root.error !== undefined && root.error !== null
    const tolerated = opts.toleratedStatuses?.includes(String(root.status)) ?? false
    if (response.ok && (!hasError || tolerated)) {
      if (!isJson(value))
        throw new ProviderError('unknown', `${label} 返回无效 JSON；不会自动重新提交`, {
          ...(method === 'POST' ? { outcome: 'unknown' as const } : {}),
          retryable: false,
        })
      opts.onHeaders?.(response.headers)
      return root
    }
    const error = httpError({
      label,
      status: response.status,
      body: value,
      method,
      secrets,
      classify,
    })
    if (error.retryable && attempt < retries) {
      attempt += 1
      await pause(retryDelayMs, ctx.signal)
      continue
    }
    throw error
  }
}
