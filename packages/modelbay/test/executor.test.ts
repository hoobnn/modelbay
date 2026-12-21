import { describe, expect, it, vi } from 'vite-plus/test'
import {
  bailian,
  createAdapterContext,
  createModelbay,
  ProviderError,
  type ModelExecutor,
  type VideoExecution,
} from '../src/index'

const secrets = {
  ARK_API_KEY: 'metered-ark',
  ARK_AGENT_PLAN_API_KEY: 'plan-ark',
  BAILIAN_API_KEY: 'metered-bailian',
  QWEN_TOKEN_PLAN_API_KEY: 'plan-qwen',
  MINIMAX_API_KEY: 'minimax-secret',
}
const imageRequest = {
  capability: 'image.generate' as const,
  model: 'ark-plan:doubao-seedream-5.0-pro',
  input: { prompt: 'sea', count: 1 },
}
const videoRequest = {
  capability: 'video.generate' as const,
  model: 'wan3.0-video',
  input: { prompt: 'sea' },
}

describe('按客户端替换执行器，保留平台适配器和任务生命周期', () => {
  it('自定义模型 ID 中的版本标签穿过 SDK 和兼容适配器后仍完整', async () => {
    const chat = vi.fn<NonNullable<ModelExecutor['chat']>>(async () => ({
      state: 'succeeded',
      outputs: [],
    }))
    const client = createModelbay({
      secrets: {
        OPENAI_COMPATIBLE_API_KEY: 'fixture',
        OPENAI_COMPATIBLE_BASE_URL: 'https://example.test/v1',
      },
      executor: { chat },
    })
    await client.generate({
      capability: 'text.chat',
      model: 'openai-compatible:team/my-model:v2',
      input: { messages: [{ role: 'user', content: 'hi' }] },
    })
    expect(chat).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ model: 'team/my-model:v2' }),
    )
  })

  it('并发客户端使用各自的实现，单独替换对话仍可用默认生图', async () => {
    const chat =
      (text: string): ModelExecutor['chat'] =>
      async () => ({
        state: 'succeeded',
        outputs: [{ type: 'text', text }],
      })
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ data: [{ b64_json: 'AQ==' }] }),
    )
    const clients = ['one', 'two'].map((text) =>
      createModelbay({ executor: { chat: chat(text) }, secrets, fetch }),
    )
    const answers = await Promise.all(
      clients.map((client) =>
        client.generate({
          capability: 'text.chat',
          model: 'minimax:MiniMax-M4',
          input: { messages: [{ role: 'user', content: 'hi' }] },
        }),
      ),
    )
    expect(answers.map(({ outputs }) => outputs[0])).toEqual([
      { type: 'text', text: 'one' },
      { type: 'text', text: 'two' },
    ])
    expect(fetch).not.toHaveBeenCalled()
    expect((await clients[0]!.generate(imageRequest)).outputs).toHaveLength(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('替换 Responses 实现时仍通过平台发送存储策略和加密续传字段', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({}))
    const client = createModelbay({
      secrets: { OPENAI_API_KEY: 'fixture' },
      fetch,
      executor: {
        async chat(request) {
          await request.post(JSON.stringify({ model: request.model, input: 'hi', store: true }))
          return { state: 'succeeded', outputs: [{ type: 'text', text: 'ok' }] }
        },
      },
    })
    await client.generate({
      capability: 'text.chat',
      model: 'openai:gpt-6.1-sol',
      input: { messages: [{ role: 'user', content: 'hi' }] },
    })
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/responses')
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      store: false,
      include: ['reasoning.encrypted_content'],
    })
  })

  it('替换事件解码后仍由 DeepSeek 校验终包，缺失时不能把增量当成完整结果', async () => {
    let complete = true
    const client = createModelbay({
      secrets: { DEEPSEEK_API_KEY: 'fixture' },
      fetch: async () => new Response('test', { headers: { 'content-type': 'text/event-stream' } }),
      executor: {
        async *events(stream) {
          const text = await new Response(stream).text()
          yield { type: 'response.output_text.delta', delta: 'partial' }
          if (complete)
            yield {
              type: 'response.completed',
              response: {
                status: 'completed',
                output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
              },
            }
        },
      },
    })
    const run = () =>
      client.generate({
        capability: 'text.chat',
        model: 'deepseek:deepseek-flash',
        input: { messages: [{ role: 'user', content: 'hi' }], extra: { api: 'responses' } },
      })
    await expect(run()).resolves.toMatchObject({ outputs: [{ type: 'text', text: 'test' }] })
    complete = false
    await expect(run()).rejects.toThrow('缺少终止事件')
  })

  it('图片执行器只拿到套餐渠道的模型和提交入口，产物仍受方舟下载域名校验', async () => {
    const image = vi.fn<ModelExecutor['image']>(async (request) => {
      await request.post(JSON.stringify({ model: request.model }))
      return { images: [{ url: 'https://untrusted.example/1.png' }] }
    })
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({}))
    const client = createModelbay({ secrets, fetch, executor: { image } })
    await expect(
      client.generate({ ...imageRequest, input: { prompt: 'sea', count: 2 } }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(image).not.toHaveBeenCalled()
    await expect(client.generate(imageRequest)).rejects.toThrow('超出允许的下载域名')
    const input = image.mock.calls[0]![0]
    expect(input).toMatchObject({
      protocol: 'seedream',
      model: 'doubao-seedream-5.0-pro',
      count: 1,
    })
    expect(JSON.stringify(input)).not.toContain('plan-ark')
    expect(input).not.toHaveProperty('ctx')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]![0]).toBe(
      'https://ark.cn-beijing.volces.com/api/plan/v3/images/generations',
    )
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get('authorization')).toBe(
      'Bearer plan-ark',
    )
  })

  it('千问套餐的提交与原生序列化并发竞争时只发一次，按原渠道查询并取消', async () => {
    const replies = [
      { output: { task_id: 'job/1' } },
      { output: { task_status: 'RUNNING' } },
      { output: { task_status: 'CANCELED' } },
    ]
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(replies.shift()))
    let duplicate: unknown
    const ctx = createAdapterContext({
      secrets,
      fetchImpl: fetch,
      executor: {
        async startVideo(request, submitNative) {
          const task = submitNative!()
          duplicate = await request.post('{}').catch((error: unknown) => error)
          return task
        },
      },
    })
    const adapter = bailian.createQwenPlanAdapter(bailian.models)
    const submitted = await adapter.submit(videoRequest, ctx)
    if (submitted.state !== 'pending') throw new Error('expected a remote ID')
    expect(submitted.remoteId).toBe('job/1')
    expect(duplicate).toMatchObject({ retryable: false, outcome: 'unknown' })
    await adapter.poll!(submitted.remoteId, ctx)
    await adapter.cancel!(submitted.remoteId, ctx)
    const base = 'https://token-plan.maas.qianwenaiapi.com/api/v1'
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      base + '/services/aigc/video-generation/video-synthesis',
      base + '/tasks/job%2F1',
      base + '/tasks/job%2F1/cancel',
    ])
    for (const [, init] of fetch.mock.calls)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer plan-qwen')
  })

  it('提交后执行器异常不回退、不暴露原始内容，提交前取消无需启动执行器', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ output: { task_id: 'job/2' } }),
    )
    const startVideo = vi.fn(async (request: VideoExecution) => {
      await request.post('{}')
      throw new Error('provider error plan-qwen')
    })
    const client = createModelbay({ secrets, fetch, executor: { startVideo } })
    const submit = (signal?: AbortSignal) =>
      client.generate({
        ...videoRequest,
        model: 'qwen-plan:wan3.0-video',
        signal,
      })
    await expect(submit(AbortSignal.abort())).rejects.toMatchObject({ code: 'cancelled' })
    expect(startVideo).not.toHaveBeenCalled()
    const failure = submit()
    await expect(failure).rejects.toMatchObject({
      code: 'unknown',
      outcome: 'unknown',
      retryable: false,
    })
    await expect(failure).rejects.not.toThrow('plan-qwen')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('替换向量调用后保留批次索引和请求 ID，已返回的调用不能在后台补发', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const embed = vi.fn<ModelExecutor['embed']>(async () => ({
      data: [
        { index: 1, embedding: [2] },
        { index: 0, embedding: [1] },
      ],
      requestId: 'request-1',
    }))
    const ctx = createAdapterContext({ secrets, fetchImpl: fetch, executor: { embed } })
    const value = await bailian.textEmbed({ texts: ['a', 'b'] }, ctx, bailian.models)
    expect(value).toMatchObject({
      data: [
        { index: 1, embedding: [2] },
        { index: 0, embedding: [1] },
      ],
      request_id: 'request-1',
    })
    await expect(embed.mock.calls[0]![0].post('{}')).rejects.toBeInstanceOf(ProviderError)
    expect(fetch).not.toHaveBeenCalled()
  })
})
