/**
 * Bailian / DashScope HTTP transport: fetch, retry rules, redaction and error mapping.
 *
 * Only `ctx.fetch` and `ctx.secret` are used; the raw upstream error code/message is
 * preserved in `ProviderError.cause` (with credentials scrubbed).
 */
import { ProviderError, redact, type ProviderErrorCode } from '@modelbay/core'
import type { AdapterContext, AssetRef, LoadedFile } from '@modelbay/core'
import {
  asJson,
  readAsset as loadAsset,
  readJson,
  redact as maskSecrets,
  send,
  withRetry,
  type Json,
  type Method,
  type TransportMessages,
} from '@modelbay/shared'

export {
  arr,
  asJson,
  isJson,
  readJson,
  readText,
  retryableFor,
  send,
  transportError,
  withRetry,
  type Json,
  type Method,
  type TransportMessages,
} from '@modelbay/shared'

/** Remove known secrets first (longest first), then the generic core redactor. */
export function scrub(text: string, secrets: Array<string | undefined>): string {
  return redact(maskSecrets(text, secrets, { mask: '<redacted>' }))
}

export const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com'

/**
 * Canonical secret name is `BAILIAN_API_KEY` (used by the `modelbay` entry / CLI).
 * `DASHSCOPE_API_KEY` is accepted as an alias so hosts that already use the upstream
 * name keep working without any change.
 */
export const API_KEY_NAMES = ['BAILIAN_API_KEY', 'DASHSCOPE_API_KEY'] as const

/** All configured API key values, used for error/log redaction. */
export function apiKeySecrets(ctx: AdapterContext): Array<string | undefined> {
  return API_KEY_NAMES.map((name) => ctx.secret(name))
}

/** 宿主的百炼设置（ctx.settings）；没有这层配置时为空对象。 */
export function bailianSettings(ctx: Pick<AdapterContext, 'settings'>): Json {
  return asJson(ctx.settings)
}

const REGION_HOSTS: Record<string, string> = {
  'cn-beijing': DEFAULT_BASE_URL,
  'ap-southeast-1': 'https://dashscope-intl.aliyuncs.com',
  'us-east-1': 'https://dashscope-us.aliyuncs.com',
}

/**
 * 请求域名。优先级：
 * 1. MCP / CLI 的 `BAILIAN_BASE_URL` / `DASHSCOPE_BASE_URL`（整体换域名）；
 * 2. 宿主 `settings.workspaceId` + `settings.region`：`https://{workspaceId}.{region}.maas.aliyuncs.com`；
 * 3. 宿主 `settings.region` 对应的 DashScope 兼容端点；
 * 4. 北京地域默认域名。
 */
export function baseUrl(ctx: AdapterContext): string {
  const override =
    ctx.secret('BAILIAN_BASE_URL')?.trim() || ctx.secret('DASHSCOPE_BASE_URL')?.trim()
  // 只认完整的 http(s) 地址；其余（宿主把任意密钥名都映射成同一个值时）按未设置处理
  if (override && /^https?:\/\/\S+$/i.test(override)) return override
  const settings = bailianSettings(ctx)
  const region =
    typeof settings.region === 'string' && settings.region ? settings.region : 'cn-beijing'
  const workspaceId = typeof settings.workspaceId === 'string' ? settings.workspaceId.trim() : ''
  if (workspaceId) {
    if (!/^[a-zA-Z0-9-]+$/.test(workspaceId) || !/^[a-z0-9-]+$/.test(region))
      throw new ProviderError('invalid_input', '业务空间 ID 或地域格式无效')
    return `https://${workspaceId}.${region}.maas.aliyuncs.com`
  }
  return REGION_HOSTS[region] ?? DEFAULT_BASE_URL
}

/**
 * 部分模型只在业务空间专属域名上提供。还是 DashScope 公共域名时，在上传素材和提交之前报错，
 * 免得用户拿到一条看不出原因的上游错误。
 */
export function requireWorkspaceHost(ctx: AdapterContext, title: string): void {
  if (!/^https?:\/\/dashscope(?:-[a-z]+)?\.aliyuncs\.com(?:[/:]|$)/i.test(baseUrl(ctx))) return
  throw new ProviderError(
    'invalid_input',
    `${title} 只支持业务空间专属域名：请在百炼设置里填写业务空间 ID，或把 BAILIAN_BASE_URL 设为 https://{业务空间 ID}.cn-beijing.maas.aliyuncs.com；已订阅 Token Plan 的可改用 bailian-plan: 或 qwen-plan: 前缀`,
  )
}

/** 任务轮询间隔：宿主设置优先，其次 MCP 的环境变量，默认 10 秒。 */
export function pollAfter(ctx: AdapterContext): number {
  const fromSettings = bailianSettings(ctx).pollIntervalMs
  const value =
    typeof fromSettings === 'number'
      ? fromSettings
      : Number(ctx.secret('BAILIAN_POLL_INTERVAL_MS') ?? ctx.secret('DASHSCOPE_POLL_INTERVAL_MS'))
  return Number.isFinite(value) && value >= 1000 ? value : 10_000
}

/** 读素材：优先宿主的 `files.read`（带媒体元数据），回退到 `assets.load`。 */
export async function readAsset(ctx: AdapterContext, ref: AssetRef): Promise<LoadedFile> {
  const loaded = await loadAsset(ctx, ref, '读取参考素材需要宿主提供素材来源')
  if (ctx.files) return loaded
  return { data: loaded.data, mime: (loaded.mime || ref.mime || '').toLowerCase() }
}

export function apiKey(ctx: AdapterContext): string {
  for (const name of API_KEY_NAMES) {
    const value = ctx.secret(name)?.trim()
    if (value) return value
  }
  throw new ProviderError('auth', '请配置 DASHSCOPE_API_KEY')
}

export function requestMessages(method: Method): TransportMessages {
  const failed =
    method === 'GET' ? '百炼请求中断或网络不可用' : '百炼提交状态未知；请先恢复查询，勿重新生成'
  return { cancelled: failed, network: failed, timeout: failed }
}

/** Map the upstream `{ code, message }` to a normalized error, keeping the raw detail in `cause`. */
export function remoteError(status: number, value: unknown, ctx: AdapterContext): ProviderError {
  const data = asJson(value)
  const error = asJson(data.error)
  const code = String(error.code ?? data.code ?? '').toLowerCase()
  const raw = String(error.message ?? data.message ?? `百炼 HTTP ${status}`)
  // 转售模型要先在控制台开通。没开通时上游照样收下任务，再以 InvalidParameter 失败
  const inactive = /product is not activated/i.test(raw)
  const message =
    (inactive ? '该模型还没有开通：请在百炼控制台的模型广场找到它并开通，再重试。上游提示：' : '') +
    maskSecrets(raw, apiKeySecrets(ctx), { mask: '[REDACTED]', tokens: true })
  const normalized: ProviderErrorCode =
    inactive || status === 401 || status === 403 || /apikey|accessdenied|unauthorized/.test(code)
      ? 'auth'
      : /quota|arrear|balance|insufficient/.test(code)
        ? 'quota'
        : /inspection|inappropriate|safety|contentfilter/.test(code)
          ? 'content_policy'
          : status === 429 || /throttl|ratelimit/.test(code)
            ? 'rate_limit'
            : status === 408 || status === 504
              ? 'timeout'
              : status >= 500
                ? 'unavailable'
                : status >= 400 || /invalid|unsupported/.test(code)
                  ? 'invalid_input'
                  : 'unknown'
  return new ProviderError(normalized, message, {
    cause: { status, code: String(error.code ?? data.code ?? ''), message },
  })
}

export interface RequestOptions {
  method?: Method
  /** `X-DashScope-Async: enable` for asynchronous tasks. */
  asyncTask?: boolean
  /** `X-DashScope-OssResourceResolve: enable` for uploaded OSS assets. */
  oss?: boolean
  extraHeaders?: Record<string, string>
}

/** Send a request and return the raw response; HTTP errors are mapped to a ProviderError. */
export async function requestResponse(
  ctx: AdapterContext,
  path: string,
  body?: Json | string,
  opts: RequestOptions = {},
): Promise<Response> {
  const method: Method = opts.method ?? (body === undefined ? 'GET' : 'POST')
  const messages = requestMessages(method)
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey(ctx)}`,
    'Content-Type': 'application/json',
    ...opts.extraHeaders,
    ...(opts.asyncTask ? { 'X-DashScope-Async': 'enable' } : {}),
    ...(opts.oss ? { 'X-DashScope-OssResourceResolve': 'enable' } : {}),
  }
  const res = await send(
    ctx,
    baseUrl(ctx) + path,
    {
      method,
      headers,
      ...(body === undefined
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    },
    messages,
  )
  if (!res.ok) {
    const data = await readJson(ctx, res, method, messages)
    throw withRetry(remoteError(res.status, data, ctx), method, res.status)
  }
  return res
}

/** Send a JSON request and return the parsed business object; throws a mapped ProviderError. */
export async function requestJson(
  ctx: AdapterContext,
  path: string,
  body?: Json | string,
  opts: RequestOptions = {},
): Promise<Json> {
  const method: Method = opts.method ?? (body === undefined ? 'GET' : 'POST')
  const res = await requestResponse(ctx, path, body, opts)
  const value = await readJson(ctx, res, method, requestMessages(method))
  const data = asJson(value)
  if (Object.keys(data).length === 0) {
    const message =
      value === null ? '百炼返回无效 JSON；请勿自动重新提交生成任务' : '百炼返回空响应'
    throw new ProviderError('unknown', message, {
      retryable: false,
      ...(method === 'POST' ? { outcome: 'unknown' as const } : {}),
    })
  }
  if (data.code || data.error)
    throw withRetry(remoteError(res.status, data, ctx), method, res.status)
  return data
}
