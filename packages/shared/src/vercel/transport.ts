import { ProviderError } from '@modelbay/core'
import { InvalidArgumentError } from '@ai-sdk/provider'
import { asJson } from '../http'

/**
 * The SDK requires a key to construct its own headers. Modelbay discards those
 * headers, authenticates inside the platform and only accepts the JSON body.
 */
export function transport(request: { baseURL: string; post(body: string): Promise<Response> }) {
  return {
    baseURL: request.baseURL,
    apiKey: 'handled-by-modelbay',
    fetch: async (_url: unknown, init?: RequestInit) => {
      if (typeof init?.body !== 'string')
        throw new ProviderError('invalid_input', '模型请求需要 JSON')
      return request.post(init.body)
    },
  }
}

/** Recover a classified transport error wrapped by the AI SDK. */
export function providerError(error: unknown): ProviderError | undefined {
  const seen = new Set<unknown>()
  for (let e = error; e && typeof e === 'object' && !seen.has(e); e = asJson(e).cause) {
    if (e instanceof ProviderError) return e
    if (InvalidArgumentError.isInstance(e))
      return new ProviderError('invalid_input', '执行器不支持该请求参数')
    seen.add(e)
  }
}

/** Adapt platforms that validate and classify the JSON reply before returning it. */
export function jsonTransport(request: {
  baseURL: string
  post(body: string): Promise<Record<string, unknown>>
}) {
  return transport({
    baseURL: request.baseURL,
    post: async (body) => Response.json(await request.post(body)),
  })
}
