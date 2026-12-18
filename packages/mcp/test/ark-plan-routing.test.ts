/**
 * 方舟 MCP 按渠道选适配器：`ark-plan:` 前缀与只配套餐 key 时走 /api/plan/v3，不悄悄按量计费。
 */
import { createAdapterContext, readSecrets } from '@modelbay/core'
import { describe, expect, it } from 'vite-plus/test'
import { createMcpAssetSource } from '../src/assets'
import { generateTools } from '../src/generate'
import { effectiveChannel } from '../src/launch'
import { createHandlers } from '../src/routing'
import { MCP_TOOL_GROUPS } from '../src/types'
import { platformOf } from './fixtures'

interface Captured {
  url: string
  auth: string | null
  model?: string
}

function handlersWith(env: Record<string, string>, reply?: (url: string) => Response | undefined) {
  const platform = platformOf('ark')
  const adapters = platform.createAdapters()
  const adapter = adapters.find((item) => item.channels.includes(platform.primaryChannel))!
  const captured: Captured[] = []
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({
      url: String(url),
      model: typeof init?.body === 'string' ? JSON.parse(init.body).model : undefined,
      auth: new Headers(init?.headers).get('authorization'),
    })
    const custom = reply?.(String(url))
    if (custom) return custom
    if (String(url).includes('/chat/completions'))
      return new Response(
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } },
      )
    return Response.json({ data: [{ b64_json: 'AAAA' }], usage: { generated_images: 1 } })
  }) as typeof fetch
  const channel = effectiveChannel(platform, (name) => Boolean(env[name]))
  const handlers = createHandlers({
    set: generateTools(platform, { adapter, channel }),
    adapter,
    adapters,
    ...(platform.channelSecrets ? { channelSecrets: platform.channelSecrets } : {}),
    context: createAdapterContext({
      secrets: readSecrets(platform.secrets, env),
      fetchImpl,
      assets: createMcpAssetSource({ fetchImpl }),
    }),
    groups: MCP_TOOL_GROUPS.all,
    secrets: platform.secrets,
    primaryChannel: channel,
    serverInfo: { name: 'test', version: '0.0.0' },
  })
  return { handlers, captured }
}

const BOTH = { ARK_API_KEY: 'api-key', ARK_AGENT_PLAN_API_KEY: 'plan-key' }

describe('方舟 MCP 按渠道路由', () => {
  it('只配套餐时不提供按量音频工具，双密钥时也拒绝显式套餐前缀', async () => {
    const plan = handlersWith({ ARK_AGENT_PLAN_API_KEY: 'plan-key' })
    expect((await plan.handlers.listTools()).some((t) => t.name === 'generate_audio')).toBe(false)
    expect((await plan.handlers.callTool('generate_audio', { prompt: '风声' })).isError).toBe(true)
    expect(plan.captured).toEqual([])

    const id = 'doubao-seed-audio-1-5-261128'
    const { handlers, captured } = handlersWith(BOTH, () =>
      Response.json({ content: { audios: [{ url: 'https://example.volces.com/a.wav' }] } }),
    )
    await expect(
      handlers.callTool('generate_audio', { model: 'ark-plan:' + id, prompt: '风声' }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await handlers.callTool('generate_audio', { prompt: '风声' })
    expect(captured).toEqual([
      {
        url: 'https://ark.cn-beijing.volces.com/api/v3/contents/generations',
        auth: 'Bearer api-key',
        model: id,
      },
    ])
  })

  it('只配套餐 key、不传模型：走套餐', async () => {
    const { handlers, captured } = handlersWith({ ARK_AGENT_PLAN_API_KEY: 'plan-key' })
    const res = await handlers.callTool('generate_image', { prompt: '猫' })
    expect(res.isError).toBeFalsy()
    expect(captured[0]!.url).toContain('/api/plan/v3')
    expect(captured[0]!.auth).toBe('Bearer plan-key')
  })

  it('两个 key 都配：ark-plan: 前缀走套餐，ark: 前缀走按量', async () => {
    const plan = handlersWith(BOTH)
    await plan.handlers.callTool('generate_image', {
      model: 'ark-plan:doubao-seedream-5.0-pro',
      prompt: '猫',
    })
    expect(plan.captured[0]!.url).toContain('/api/plan/v3')
    expect(plan.captured[0]!.auth).toBe('Bearer plan-key')

    const api = handlersWith(BOTH)
    await api.handlers.callTool('generate_image', {
      model: 'ark:doubao-seedream-5-0-pro-260628',
      prompt: '猫',
    })
    expect(api.captured[0]!.url).not.toContain('/api/plan/')
    expect(api.captured[0]!.auth).toBe('Bearer api-key')
  })

  it.each(['minimax-m4', 'deepseek-v4.1-flash-1214'])(
    '原套餐 ID %s 不带前缀仍走套餐',
    async (model) => {
      const { handlers, captured } = handlersWith(BOTH)
      const res = await handlers.callTool('chat', { model, prompt: 'hi' })
      expect(res.isError).toBeFalsy()
      expect(captured).toEqual([
        { url: expect.stringContaining('/api/plan/v3'), auth: 'Bearer plan-key', model },
      ])
    },
  )

  it.each([
    'doubao-seed-2-2-turbo-261215',
    'coze-2-2-turbo-261215',
    'deepseek-v4-1-flash-261214',
    'deepseek-v4-1-flash-economy-261214',
  ])('按量对话保留完整快照 ID %s', async (model) => {
    const { handlers, captured } = handlersWith(BOTH)
    const res = await handlers.callTool('chat', { model: `ark:${model}`, prompt: 'hi' })
    expect(res.isError).toBeFalsy()
    expect(captured).toEqual([
      { url: expect.stringContaining('/api/v3/chat/completions'), auth: 'Bearer api-key', model },
    ])
  })

  it.each([
    ['ark:deepseek-v4-1-flash-1214-261214', 'deepseek-v4-1-flash-261214'],
    ['deepseek-v4-1-flash-1214-economy-261214', 'deepseek-v4-1-flash-economy-261214'],
  ])('0.8.3 的 %s 在按量请求里换成当前快照', async (legacy, model) => {
    const { handlers, captured } = handlersWith(BOTH)
    await handlers.callTool('chat', { model: legacy, prompt: 'hi' })
    expect(captured).toEqual([
      { url: expect.stringContaining('/api/v3/chat/completions'), auth: 'Bearer api-key', model },
    ])
  })

  it('DeepSeek 1214 允许显式切换渠道，不把标准版和经济版混用', async () => {
    const { handlers, captured } = handlersWith(BOTH)
    for (const model of ['ark-plan:deepseek-v4-1-flash-261214', 'ark:deepseek-v4.1-flash-1214']) {
      expect((await handlers.callTool('chat', { model, prompt: 'hi' })).isError).toBeFalsy()
    }
    await expect(
      handlers.callTool('chat', {
        model: 'ark-plan:deepseek-v4-1-flash-economy-261214',
        prompt: 'hi',
      }),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(captured).toEqual([
      {
        url: expect.stringContaining('/api/plan/v3'),
        auth: 'Bearer plan-key',
        model: 'deepseek-v4.1-flash-1214',
      },
      {
        url: expect.stringContaining('/api/v3'),
        auth: 'Bearer api-key',
        model: 'deepseek-v4-1-flash-261214',
      },
    ])
  })

  it.each(['deepseek-v4.1-flash-1214', 'volc/deepseek-v4.1-flash-1214'])(
    '只有按量密钥时，旧套餐 ID %s 不静默改走计费渠道',
    async (model) => {
      const { handlers, captured } = handlersWith({ ARK_API_KEY: 'api-key' })
      await expect(handlers.callTool('chat', { model, prompt: 'hi' })).rejects.toMatchObject({
        code: 'auth',
      })
      expect(captured).toEqual([])
    },
  )

  it('已下线的套餐模型不再发请求，也不回落到按量渠道', async () => {
    const { handlers, captured } = handlersWith(BOTH)
    const res = await handlers.callTool('chat', { model: 'ark-plan:kimi-k3', prompt: 'hi' })
    expect(res.isError).toBe(true)
    expect(JSON.stringify(res.content)).toContain('已归档')
    expect(captured).toHaveLength(0)
  })

  it('只配套餐 key：工具清单的默认模型也是套餐渠道', async () => {
    const { handlers } = handlersWith({ ARK_AGENT_PLAN_API_KEY: 'plan-key' })
    const tool = (await handlers.listTools()).find((item) => item.name === 'generate_image')!
    const model = (tool.inputSchema.properties as Record<string, { default?: unknown }>).model!
    expect(String(model.default)).toMatch(/^ark-plan:/)
  })

  it('重启后查不记得渠道的任务：按量查不到就去套餐查', async () => {
    const { handlers, captured } = handlersWith(BOTH, (url) => {
      if (!url.includes('/tasks/')) return undefined
      return url.includes('/api/plan/')
        ? Response.json({ id: 'cgt-1', status: 'running' })
        : Response.json({ error: { code: 'NotFound', message: 'not found' } }, { status: 404 })
    })
    const res = await handlers.callTool('get_job', { task_id: 'cgt-1' })
    expect(res.isError).toBeFalsy()
    expect(captured.map((item) => item.auth)).toEqual(['Bearer api-key', 'Bearer plan-key'])
  })
})
