import { ProviderError, type AdapterContext, type ChatExecution } from '@modelbay/core'
import { executeChat } from './execution'
import type { Json } from './http'

/** extra 里不允许覆盖的请求字段：模型、输入、流式开关和工具由这里决定 */
const RESERVED = new Set([
  'model',
  'messages',
  'stream',
  'stream_options',
  'tools',
  'tool_choice',
  'response_format',
])

/** Filter transport fields before validating or forwarding provider-specific options. */
export function chatExtras(extra?: Json): Json {
  return Object.fromEntries(Object.entries(extra ?? {}).filter(([key]) => !RESERVED.has(key)))
}

/**
 * SSE 响应必须以 data: [DONE] 结束，否则视为中断：AI SDK 不检查这一点，
 * 半截回答会被当成完整结果
 */
export function requireSseDone(
  res: Response,
  error: () => ProviderError,
  maxLineLength?: number,
): Response {
  if (!res.body || !res.headers.get('content-type')?.includes('text/event-stream')) return res
  const decoder = new TextDecoder()
  let tail = ''
  let length = 0
  let done = false
  // 只检查完整的 SSE data 行。正文里的同名字符串不能充当终止帧。
  const endLine = () => {
    if (tail.startsWith('data:'))
      done = length === tail.length && /^data:[ \t]*\[DONE\][ \t]*$/.test(tail)
    length = 0
    tail = ''
  }
  const body = res.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        const lines = decoder.decode(chunk, { stream: true }).split(/[\r\n]/)
        for (const [i, part] of lines.entries()) {
          if (i) endLine()
          length += part.length
          if (maxLineLength && length > maxLineLength)
            throw new ProviderError('unknown', '流式消息超过预算')
          if (tail.length < 64) tail += part.slice(0, 64 - tail.length)
        }
        controller.enqueue(chunk)
      },
      flush(controller) {
        endLine()
        if (!done) controller.error(error())
      },
    }),
  )
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  })
}

export interface ChatOptions extends Omit<
  ChatExecution,
  'signal' | 'onText' | 'post' | 'protocol'
> {
  ctx: Pick<AdapterContext, 'signal' | 'stream' | 'executor'>
  protocol?: ChatExecution['protocol']
  fetch: typeof globalThis.fetch
}

/** Bind authentication and route before selecting a chat implementation. */
export function chatCompletion(options: ChatOptions) {
  const { ctx, fetch, input, protocol = 'chat-completions', ...request } = options
  const path = protocol === 'responses' ? '/responses' : '/chat/completions'
  return executeChat(ctx, {
    ...request,
    protocol,
    input:
      input.extra && protocol === 'chat-completions'
        ? { ...input, extra: chatExtras(input.extra) }
        : input,
    signal: ctx.signal,
    onText: ctx.stream,
    post: (body) => fetch(request.baseURL + path, { method: 'POST', body }),
  })
}
