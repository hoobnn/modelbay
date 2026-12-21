/** 用公开 SDK 的真实适配器运行 MCP 工具，只在 fetch 边界截获请求。 */
import { createAdapterContext, readSecrets } from 'modelbay'
import { createMcpAssetSource } from '../src/assets'
import { generateTools } from '../src/generate'
import { effectiveChannel } from '../src/launch'
import { createHandlers } from '../src/routing'
import { MCP_TOOL_GROUPS } from '../src/types'
import { platformOf } from './fixtures'

type Env = Record<string, string>

function handlers(key: string, env: Env, fetchImpl: typeof fetch, multiChannel: boolean) {
  const platform = platformOf(key)
  const adapters = platform.createAdapters()
  const adapter = adapters.find((a) => a.channels.includes(platform.primaryChannel))!
  const secrets = readSecrets(platform.secrets, env)
  const channel = multiChannel
    ? effectiveChannel(platform, (name) => Boolean(secrets[name]))
    : platform.primaryChannel
  const channels = Object.entries(platform.channelSecrets ?? {})
    .filter(([, keys]) => keys.some((name) => secrets[name]))
    .map(([id]) => id)
  return createHandlers({
    set: generateTools(platform, { adapter, ...(multiChannel ? { channel, channels } : {}) }),
    adapter,
    ...(multiChannel ? { adapters, channelSecrets: platform.channelSecrets } : {}),
    context: createAdapterContext({
      secrets,
      fetchImpl,
      assets: createMcpAssetSource({ fetchImpl }),
    }),
    groups: MCP_TOOL_GROUPS.all,
    secrets: platform.secrets,
    primaryChannel: channel,
    serverInfo: { name: 'test', version: '0.0.0' },
  })
}

export interface Captured<Body = Record<string, unknown>> {
  url: string
  method: string
  body: Body
  form?: FormData
}

/** 在主渠道检查 JSON 和上传表单。 */
export function recordedHandlers<Body = Record<string, unknown>>(
  key: string,
  env: Env,
  reply: (url: string, method: string) => Response,
) {
  const captured: Captured<Body>[] = []
  const fetchImpl: typeof fetch = async (url, init) => {
    const method = init?.method ?? 'GET'
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    const form = init?.body instanceof FormData ? init.body : undefined
    captured.push({ url: String(url), method, body, form })
    return reply(String(url), method)
  }
  return { handlers: handlers(key, env, fetchImpl, false), captured }
}

/** 同时加载按量和套餐适配器，记录最终请求渠道和凭据。 */
export function planHandlers(key: string, env: Env, reply: (url: string) => Response | undefined) {
  const captured: Array<{ url: string; auth: string | null; model?: string }> = []
  const fetchImpl: typeof fetch = async (url, init) => {
    captured.push({
      url: String(url),
      auth: new Headers(init?.headers).get('authorization'),
      model: typeof init?.body === 'string' ? JSON.parse(init.body).model : undefined,
    })
    return (
      reply(String(url)) ??
      new Response(
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } },
      )
    )
  }
  return { handlers: handlers(key, env, fetchImpl, true), captured }
}
