/** 方舟在共享传输层上补充请求大小限制与流内业务错误归类。 */
import { ProviderError } from '@modelbay/core'
import {
  asJson,
  defaultClassify,
  redactSecrets,
  request as requestJson,
  type RequestOptions,
} from '@modelbay/shared'
export {
  asJson,
  defaultClassify,
  httpError,
  isJson,
  readJson,
  redactSecrets,
  retryableFor,
  send,
  transportError,
  withRetry,
  type ErrorClassifier,
  type Json,
  type TransportMessages,
} from '@modelbay/shared'

/**
 * 把平台的 `{ code, message }` 错误对象归类成 `ProviderError`（脱敏）。
 * 用于没有 HTTP 失败状态可看的位置：流内错误帧、图片逐项错误、失败的视频任务。
 */
export function errorInfo(
  value: unknown,
  status: number,
  label: string,
  secrets: Array<string | undefined>,
): ProviderError {
  const error = asJson(value)
  const name = String(error.code ?? '')
  const message = redactSecrets(
    typeof error.message === 'string' ? error.message : `${label} 请求失败（HTTP ${status}）`,
    secrets,
  )
  return new ProviderError(defaultClassify(status, `${name} ${message}`.toLowerCase()), message)
}

/** 默认请求体上限。独立接口若有不同限制，由调用方从模型声明传入。 */
export const MAX_BODY_BYTES = 64 * 1024 * 1024

function bodyTooLarge(body: string, limit: number): boolean {
  // 字符数 × 3 不超过上限时不可能超；明显超过时不必再编码
  if (body.length * 3 <= limit) return false
  if (body.length > limit) return true
  return new TextEncoder().encode(body).length > limit
}

export function request(opts: RequestOptions & { maxBodyBytes?: number }) {
  const { body, label } = opts
  const maxBytes = opts.maxBodyBytes ?? MAX_BODY_BYTES
  if (body !== undefined && bodyTooLarge(body, maxBytes))
    throw new ProviderError(
      'invalid_input',
      `${label}请求体超过 ${maxBytes / 1024 / 1024} MB，请缩小参考素材`,
    )
  return requestJson(opts)
}
