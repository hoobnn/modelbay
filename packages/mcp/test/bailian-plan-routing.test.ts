/**
 * 百炼 MCP 按渠道选适配器：`bailian-plan:` 前缀、只在套餐里的模型、只配套餐 key 时走 Token Plan。
 */
import { createAdapterContext, readSecrets } from '@modelbay/core'
import { describe, expect, it } from 'vite-plus/test'
import { createMcpAssetSource } from '../src/assets'
import { generateTools } from '../src/generate'
import { effectiveChannel } from '../src/launch'
import { createHandlers } from '../src/routing'
import { MCP_TOOL_GROUPS } from '../src/types'
import { platformOf } from './fixtures'

const PLAN = 'https://token-plan.cn-beijing.maas.aliyuncs.com/'

function handlersWith(env: Record<string, string>, replies: Record<string, unknown>[] = []) {
  const platform = platformOf('bailian')
  const adapters = platform.createAdapters()
  const adapter = adapters.find((item) => item.channels.includes(platform.primaryChannel))!
  const captured: Array<{ url: string; auth: string | null; model: unknown }> = []
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({
      url: String(url),
      auth: new Headers(init?.headers).get('authorization'),
      model: JSON.parse(String(init?.body ?? '{}')).model,
    })
    const reply = replies.shift()
    if (reply) return Response.json(reply)
    return new Response(
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      { headers: { 'Content-Type': 'text/event-stream' } },
    )
  }) as typeof fetch
  const channel = effectiveChannel(platform, (name) => Boolean(env[name]))
  const handlers = createHandlers({
    set: generateTools(platform, {
      adapter,
      channel,
      channels: Object.entries(platform.channelSecrets ?? {})
        .filter(([, keys]) => keys.some((name) => env[name]))
        .map(([id]) => id),
    }),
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

const BOTH = { BAILIAN_API_KEY: 'api-key', BAILIAN_TOKEN_PLAN_API_KEY: 'plan-key' }

describe('百炼 MCP 按渠道路由', () => {
  it('按量 key 用别名 DASHSCOPE_API_KEY 时，不带模型仍走按量', async () => {
    const { handlers, captured } = handlersWith({
      DASHSCOPE_API_KEY: 'api-key',
      BAILIAN_TOKEN_PLAN_API_KEY: 'plan-key',
    })
    await handlers.callTool('chat', { prompt: '你好' })
    expect(captured[0]).toMatchObject({ auth: 'Bearer api-key', model: 'qwen4-max' })
  })

  it('只配套餐 key、不传模型：走 Token Plan 的默认对话模型', async () => {
    const { handlers, captured } = handlersWith({ BAILIAN_TOKEN_PLAN_API_KEY: 'plan-key' })
    const res = await handlers.callTool('chat', { prompt: '你好' })
    expect(res.isError).toBeFalsy()
    expect(captured[0]).toMatchObject({ auth: 'Bearer plan-key', model: 'qwen3.8-max' })
    expect(captured[0]!.url.startsWith(PLAN)).toBe(true)
  })

  it('已下线的套餐预览版及别名均不发请求', async () => {
    const { handlers, captured } = handlersWith(BOTH)
    for (const model of ['qwen4-max-preview', 'qwen4.0-max-preview']) {
      expect((await handlers.callTool('chat', { prompt: '你好', model })).isError).toBe(true)
    }
    expect(captured).toHaveLength(0)
  })

  it('两个 key 都配：显式指定套餐走套餐，其他共享模型走按量', async () => {
    const prefixed = handlersWith(BOTH)
    await prefixed.handlers.callTool('chat', { prompt: '你好', model: 'bailian-plan:qwen4-max' })
    expect(prefixed.captured[0]).toMatchObject({ auth: 'Bearer plan-key', model: 'qwen4-max' })

    const api = handlersWith(BOTH)
    await api.handlers.callTool('chat', { prompt: '你好', model: 'qwen4-max' })
    expect(api.captured[0]!.url.startsWith(PLAN)).toBe(false)
    expect(api.captured[0]!.auth).toBe('Bearer api-key')
  })
})

const QWEN = 'https://token-plan.maas.qianwenaiapi.com/'
const QWEN_KEY = { QWEN_TOKEN_PLAN_API_KEY: 'qwen-key' }
const decision = { state: '测试', questions: { a: { type: 'noul', instructions: '是中文吗' } } }

it('只配置千问时按套餐派生默认模型，隐藏按量专有工具，标明团队权限和实时会话', async () => {
  const { handlers, captured } = handlersWith(QWEN_KEY)
  const tools = await handlers.listTools()
  const schema = (name: string) => tools.find((item) => item.name === name)?.inputSchema.properties
  for (const name of [
    'clone_voice',
    'design_voice',
    'list_voices',
    'get_voice',
    'edit_video',
    'embed',
    'rerank',
    'animate_portrait',
    'generate_audio',
    'transcribe_file',
  ])
    expect(schema(name), name).toBeUndefined()
  expect(schema('speech_to_text')?.model?.default).toBe('qwen-plan:qwen-audio-3.0-asr-flash')
  expect(schema('generate_video')?.model?.default).toBe('qwen-plan:wan3.0-video')
  expect(schema('generate_video')?.duration?.anyOf).toContainEqual({ const: -1 })
  expect(schema('generate_image')?.model?.default).toBe('qwen-plan:qwen-image-3.0-pro')
  expect(schema('make_decision')?.model?.default).toBe('qwen-plan:decision-model')
  expect(schema('make_decision')?.questions).toMatchObject({ type: 'object' })
  expect(schema('chat')?.model?.description).toContain('在 qwen-plan 仅团队版')
  expect(schema('chat')?.model?.description).not.toContain('bailian-plan')
  expect(schema('chat')?.model?.description).not.toContain('decision-model')
  const catalog = await handlers.callTool('list_declared_models', {})
  const catalogModels = (catalog.structuredContent as { models: unknown[] }).models
  expect(catalogModels).toContainEqual(
    expect.objectContaining({
      canonicalId: 'aliyun/kimi-k2.5',
      channels: expect.arrayContaining([
        expect.objectContaining({ channel: 'qwen-plan', teamOnly: true, agentOnly: true }),
      ]),
    }),
  )
  expect(catalogModels).toContainEqual(expect.objectContaining({ session: 'realtime-voice' }))
  await handlers.callTool('chat', { prompt: '你好' })
  expect(captured[0]).toMatchObject({
    auth: 'Bearer qwen-key',
    model: 'qwen3.8-max',
    url: QWEN + 'compatible-mode/v1/chat/completions',
  })
})

it('三种凭证并存时，原生转写、决策和异步视频按显式渠道路由并在轮询时复用', async () => {
  const { handlers, captured } = handlersWith({ ...BOTH, ...QWEN_KEY }, [
    { output: { text: 'ok' } },
    { answers: { a: { noul: 1 } } },
    { answers: { a: { noul: 0.9 } } },
    { output: { task_id: 'id-1' } },
    { output: { task_status: 'SUCCEEDED', video_url: 'https://example.com/done.mp4' } },
  ])
  const asr = await handlers.callTool('speech_to_text', {
    model: 'qwen-plan:qwen-audio-3.0-asr-flash',
    audio: 'https://example.com/no-ext',
    format: 'wav',
  })
  expect(asr.structuredContent).toMatchObject({ text: 'ok' })
  await handlers.callTool('make_decision', { ...decision, model: 'qwen-plan:decision-model' })
  await handlers.callTool('make_decision', decision)
  await handlers.callTool('generate_video', {
    model: 'qwen-plan:happywan',
    prompt: '延长视频',
    reference_videos: ['https://example.com/ref.mp4'],
    reference_task_type: 'extend',
    duration: 5,
  })
  const poll = await handlers.callTool('get_job', { task_id: 'id-1' })
  expect(poll.structuredContent).toMatchObject({ completed: true })
  expect(captured.map(({ auth, url }) => [auth, url])).toEqual([
    ['Bearer qwen-key', QWEN + 'api/v1/services/aigc/multimodal-generation/generation'],
    ['Bearer qwen-key', QWEN + 'compatible-mode/v1/systemone'],
    ['Bearer plan-key', PLAN + 'compatible-mode/v1/systemone'],
    ['Bearer qwen-key', QWEN + 'api/v1/services/aigc/video-generation/video-synthesis'],
    ['Bearer qwen-key', QWEN + 'api/v1/tasks/id-1'],
  ])
})

it('缺少指定的套餐凭证时不改走其他套餐或者按量渠道', async () => {
  const { handlers, captured } = handlersWith(BOTH)
  await expect(
    handlers.callTool('speech_to_text', {
      model: 'qwen-plan:qwen-audio-3.0-asr-flash',
      audio: 'https://example.com/a.wav',
    }),
  ).rejects.toMatchObject({ code: 'auth' })
  await expect(
    handlers.callTool('generate_image', { model: 'qwen-plan:qwen-image-3.0-pro', prompt: '猫' }),
  ).rejects.toMatchObject({ code: 'auth' })
  await expect(
    handlers.callTool('clone_voice', {
      target_model: 'bailian-plan:qwen-audio-3.0-tts-plus',
      audio: 'https://example.com/a.wav',
    }),
  ).rejects.toMatchObject({ code: 'invalid_input' })
  expect(captured).toEqual([])
  const metered = handlersWith({ BAILIAN_API_KEY: 'key' })
  expect((await metered.handlers.listTools()).map(({ name }) => name)).not.toContain(
    'make_decision',
  )
})
