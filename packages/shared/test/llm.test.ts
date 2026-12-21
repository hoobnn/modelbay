import { ProviderError, type CapabilityInput } from '@modelbay/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { type ChatOptions, chatCompletion, requireSseDone } from '../src/llm'
import { sse } from './helpers'

const cut = () => new ProviderError('unknown', '回答不完整')

const chunk = (delta: Record<string, unknown>, finish: string | null = null, extra = {}) =>
  `data: ${JSON.stringify({ id: 'c', choices: [{ delta, finish_reason: finish }], ...extra })}\n\n`
const done = 'data: [DONE]\n\n'

function chat(
  reply: Response | Error,
  input: Partial<CapabilityInput<'text.chat'>> = {},
  patch: Partial<ChatOptions> = {},
) {
  const post = vi.fn<ChatOptions['post']>(async () => {
    if (reply instanceof Error) throw reply
    return reply
  })
  const stream = vi.fn()
  const opts: ChatOptions = {
    ctx: { signal: new AbortController().signal, stream },
    label: '测试',
    baseURL: 'https://llm.test/v1',
    post,
    model: 'm',
    input: { messages: [{ role: 'user', content: 'hi' }], ...input },
    image: async (ref) => ref.assetId,
    structured: 'json_schema',
    streamError: (e) => new ProviderError('unknown', `流错误:${String(e.message)}`),
    ...patch,
  }
  return {
    run: () => chatCompletion(opts),
    post,
    body: () => JSON.parse(post.mock.calls[0]![0]) as Record<string, unknown>,
    stream,
  }
}

function frames(content: string, finish: string) {
  return sse(chunk({ content }, finish) + done)
}

describe('SSE 必须以 [DONE] 结束', () => {
  it('缺少 [DONE] 时读到结尾报适配器给的错误', async () => {
    const res = requireSseDone(sse('data: {"a":1}\n\n'), cut)
    await expect(res.text()).rejects.toThrow('回答不完整')
  })

  it('收到 [DONE] 时原样读完', async () => {
    const text = 'data: {"a":1}\n\ndata: [DONE]\n\n'
    expect(await requireSseDone(sse(text), cut).text()).toBe(text)
  })

  it('正文、注释或提前出现的 [DONE] 不能掩盖后续中断', async () => {
    for (const text of [
      'data: {"content":"[DONE]"}\n\n',
      ': data: [DONE]\n\n',
      'data: [DONE]\n\ndata: {"content":"' + 'x'.repeat(150) + '"}\n\n',
    ])
      await expect(requireSseDone(sse(text), cut).text()).rejects.toThrow('回答不完整')
  })

  it('跨任意字节边界的 Unicode 和 CRLF 终止帧保持完整', async () => {
    const text = 'data: {"content":"中文"}\r\n\r\ndata: [DONE]\r\n\r\n: keepalive\r\n'
    const stream = new ReadableStream({
      start(controller) {
        for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      },
    })
    const response = new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
    expect(await requireSseDone(response, cut).text()).toBe(text)
  })

  it('非 SSE 响应原样放过', () => {
    const res = Response.json({ a: 1 })
    expect(requireSseDone(res, cut)).toBe(res)
  })
})

describe('OpenAI 兼容对话', () => {
  it('系统指令与图片顺序保持不变，SDK 不另行下载宿主交给平台的地址', async () => {
    const urls = [
      'https://example.invalid/x.png?signature=t',
      'oss://bucket/media',
      'data:image/png;base64,AQID',
    ]
    const { run, post, body } = chat(frames('好', 'stop'), {
      messages: [
        { role: 'system', content: 'sys' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'hi' },
            ...urls.map((assetId) => ({
              type: 'image' as const,
              image: { assetId, kind: 'image' as const },
            })),
          ],
        },
      ],
    })
    await run()
    expect(post).toHaveBeenCalledTimes(1)
    expect(body().messages).toEqual([
      { role: 'system', content: 'sys' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'hi' },
          ...urls.map((url) => ({ type: 'image_url', image_url: { url } })),
        ],
      },
    ])
  })

  it('平台内容过滤归为 content_policy', async () => {
    const { run } = chat(frames('部分', 'content_filter'))
    await expect(run()).rejects.toMatchObject({ code: 'content_policy' })
  })

  it('结构化输出被 token 上限截断时报 unknown，不当成功', async () => {
    const { run } = chat(frames('{"a":', 'length'), { jsonSchema: { type: 'object' } })
    await expect(run()).rejects.toMatchObject({
      code: 'unknown',
      message: '结构化输出被 token 上限截断',
    })
  })

  it('extra 不能覆盖模型、消息、流式开关和工具，其余字段照发', async () => {
    const { run, body: sent } = chat(frames('好', 'stop'), {
      extra: { model: 'evil', messages: [], stream: false, tools: [], top_p: 0.5 },
    })
    expect(await run()).toMatchObject({ outputs: [{ type: 'text', text: '好' }] })
    const body = sent()
    expect(body).toMatchObject({
      model: 'm',
      stream: true,
      messages: [{ role: 'user', content: 'hi' }],
      top_p: 0.5,
    })
    expect(body).not.toHaveProperty('tools')
  })

  it('适配器 post 抛出的 ProviderError 原样传出，不被 AI SDK 包装', async () => {
    const error = new ProviderError('quota', '欠费')
    await expect(chat(error).run()).rejects.toBe(error)
  })
})

describe('chatCompletion：流式、工具与结构化输出', () => {
  it('文本增量回调 ctx.stream，并归一化用量', async () => {
    const f = chat(
      sse(
        chunk({ content: 'he' }) +
          chunk({ content: 'llo' }, 'stop', { usage: { prompt_tokens: 3, completion_tokens: 2 } }) +
          done,
      ),
    )
    expect(await f.run()).toMatchObject({
      outputs: [{ type: 'text', text: 'hello' }],
      usage: { inputTokens: 3, outputTokens: 2 },
    })
    expect(f.stream).toHaveBeenCalledWith({ text: 'he' })
  })

  it('工具调用交回宿主，历史里的 assistant / tool / 图片消息被转换', async () => {
    const tc = {
      tool_calls: [{ index: 0, id: 'c1', function: { name: 'read', arguments: '{"a":1}' } }],
    }
    const f = chat(sse(chunk(tc, 'tool_calls') + done), {
      messages: [
        { role: 'system', content: [{ type: 'text', text: 'sys' }] },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'see' },
            { type: 'image', image: { assetId: 'data:image/png;base64,AQID', kind: 'image' } },
          ],
        },
        {
          role: 'assistant',
          content: 'ok',
          toolCalls: [{ id: 'p', name: 'read', arguments: {} }],
        },
        { role: 'tool', content: 'res', toolCallId: 'p', toolName: 'read' },
      ],
      tools: [{ name: 'read', description: 'd', parameters: { type: 'object', properties: {} } }],
    })
    expect(await f.run()).toMatchObject({
      outputs: [{ type: 'tool_calls', calls: [{ id: 'c1', name: 'read', arguments: { a: 1 } }] }],
    })
    const body = f.body()
    expect(body.tools).toHaveLength(1)
    expect(JSON.stringify(body.messages)).toContain('data:image/png;base64,AQID')
  })

  it('结构化输出：符合 Schema 返回 json，不符合报错，json_object 档把 Schema 写进系统提示', async () => {
    const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }
    const good = chat(sse(chunk({ content: '{"ok":true}' }, 'stop') + done), { jsonSchema: schema })
    expect(await good.run()).toMatchObject({ outputs: [{ type: 'json', value: { ok: true } }] })
    const bad = chat(sse(chunk({ content: '{"ok":1}' }, 'stop') + done), { jsonSchema: schema })
    await expect(bad.run()).rejects.toThrow('结构化内容')
    const loose = chat(
      sse(chunk({ content: '{"ok":true}' }, 'stop') + done),
      { jsonSchema: schema },
      { structured: 'json_object' },
    )
    await loose.run()
    expect(JSON.stringify(loose.body().messages)).toContain('Return only JSON')
  })

  it('内容过滤与空回答', async () => {
    const filtered = chat(sse(chunk({}, 'content_filter') + done))
    await expect(filtered.run()).rejects.toMatchObject({ code: 'content_policy' })
    const empty = chat(sse(chunk({}, 'stop') + done))
    await expect(empty.run()).rejects.toThrow('缺少对话内容')
  })

  it('流里的错误帧交给适配器归类；已取消和无法解析的数据各自归类', async () => {
    const frame = chat(
      sse(`data: ${JSON.stringify({ error: { message: 'boom', code: 'x' } })}\n\n`),
    )
    await expect(frame.run()).rejects.toThrow('流错误')
    const cancelled = chat(new Error('network'), {}, { ctx: { signal: AbortSignal.abort() } })
    await expect(cancelled.run()).rejects.toMatchObject({ code: 'cancelled' })
    const garbled = chat(sse('data: not-json\n\n' + done))
    await expect(garbled.run()).rejects.toMatchObject({ code: 'unknown' })
  })
})
