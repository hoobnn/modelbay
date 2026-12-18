import { describe, expect, it } from 'vite-plus/test'
import {
  ModelRegistry,
  PLATFORMS,
  createModelbay,
  defineAdapter,
  type Capability,
  type LifecycleStatus,
  type ModelDeclaration,
  type NormalizedCapability,
  type PlatformAdapter,
  type ProviderOutput,
} from '../src/index'

const SOURCE = { url: 'https://example.com/doc', checkedAt: '2026-11-04' }

function declaration(
  canonicalId: string,
  capability: NormalizedCapability,
  status: LifecycleStatus,
  channel = 'test',
  extra: Partial<ModelDeclaration> = {},
): ModelDeclaration {
  const id = canonicalId.split('/')[1] ?? canonicalId
  return {
    canonicalId,
    id,
    title: canonicalId,
    capabilities: [capability],
    channels: [{ channel, id }],
    aliases: {},
    lifecycle: { status, source: { ...SOURCE } },
    source: { ...SOURCE },
    ...extra,
  }
}

function file(url: string): ProviderOutput {
  return { type: 'file', kind: 'image', mime: 'image/png', url }
}

/** 注入的假 fetch：不联网，只返回一个成功的响应 */
function fakeFetch(): typeof fetch {
  return async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } })
}

interface Recorder {
  model?: string
  capability?: string
  polls: number
  fetches: number
}

function makeImageAdapter(rec: Recorder): PlatformAdapter {
  return defineAdapter({
    id: 'test/image',
    title: 'Test Image',
    channels: ['test'],
    models: [
      declaration('test/active-image', 'image.generate', 'active', 'test', { default: true }),
      declaration('test/sunsetting-image', 'image.generate', 'sunsetting'),
      declaration('test/retired-image', 'image.generate', 'retired'),
    ],
    async submit(request, ctx) {
      rec.model = request.model
      rec.capability = request.capability as Capability
      const response = await ctx.fetch('https://example.test/generate')
      rec.fetches += 1
      if (!response.ok) throw new Error('fake fetch failed')
      return { state: 'succeeded', outputs: [file('https://cdn.example/image.png')] }
    },
  })
}

function makeAsyncAdapter(rec: Recorder): PlatformAdapter {
  return defineAdapter({
    id: 'test/async',
    title: 'Test Async Video',
    channels: ['async'],
    models: [
      declaration('test/active-video', 'video.generate', 'active', 'async', { default: true }),
    ],
    async submit() {
      return { state: 'pending', remoteId: 'remote-1', pollAfterMs: 0 }
    },
    async poll() {
      rec.polls += 1
      if (rec.polls < 2) return { state: 'pending', pollAfterMs: 0, remote: 'running' }
      return { state: 'succeeded', outputs: [file('https://cdn.example/video.mp4')] }
    },
  })
}

describe('createModelbay 汇总入口', () => {
  it('再导出 core 公共 API 与注册表', () => {
    expect(typeof defineAdapter).toBe('function')
    expect(typeof ModelRegistry).toBe('function')
    const mb = createModelbay({
      adapters: [makeImageAdapter({ polls: 0, fetches: 0 })],
      secrets: {},
    })
    expect(mb.registry).toBeInstanceOf(ModelRegistry)
    expect(mb.registry.all()).toHaveLength(3)
    expect(mb.adapters).toHaveLength(1)
  })

  it('按量和套餐适配器共享声明，模型目录只列一次，两个渠道都可解析', () => {
    const { registry } = createModelbay({ secrets: {} })
    const catalog = PLATFORMS.flatMap((platform) => platform.models ?? [])
    expect(registry.all().map((m) => m.canonicalId)).toEqual(catalog.map((m) => m.canonicalId))
    const api = registry.resolve('ark:doubao-seedream-5-5-261028')
    const plan = registry.resolve('ark-plan:doubao-seedream-5.5')
    expect(api?.channel.channel).toBe('ark')
    expect(plan?.channel.channel).toBe('ark-plan')
    expect(plan?.declaration).toBe(api?.declaration)
  })

  it.each([
    ['deepseek-v4-1-flash-1214-261214', 'deepseek-v4-1-flash-261214'],
    ['deepseek-v4-1-flash-1214-economy-261214', 'deepseek-v4-1-flash-economy-261214'],
  ])('旧快照 %s 保留按量渠道，标准版的规范 ID 仍选套餐', (legacy, id) => {
    const { registry } = createModelbay({ secrets: {} })
    for (const ref of [legacy, `ark:${legacy}`, id, `ark:${id}`]) {
      expect(registry.resolve(ref)?.channel).toMatchObject({ channel: 'ark', id })
    }
    expect(registry.resolve(`ark-plan:${legacy}`)).toBeNull()
    expect(registry.resolve('volc/deepseek-v4.1-flash-1214')?.channel.channel).toBe('ark-plan')
  })

  it('十行调用路径：不传 model 时由 defaultFor 选 active 默认模型，结果只返回 URL', async () => {
    const rec: Recorder = { polls: 0, fetches: 0 }
    const mb = createModelbay({
      adapters: [makeImageAdapter(rec)],
      secrets: {},
      fetch: fakeFetch(),
    })
    const { outputs } = await mb.generate({
      capability: 'image.generate',
      input: { prompt: 'a cat' },
    })
    expect(rec.model).toBe('active-image')
    expect(rec.capability).toBe('image.generate')
    expect(rec.fetches).toBe(1) // 用了注入的 ctx.fetch，没有联网
    expect(outputs).toEqual([file('https://cdn.example/image.png')])
  })

  it('非 active 声明不能当默认', () => {
    const mb = createModelbay({
      adapters: [makeImageAdapter({ polls: 0, fetches: 0 })],
      secrets: {},
    })
    const selected = mb.registry.defaultFor('image.generate')
    expect(selected?.declaration.lifecycle.status).toBe('active')
    expect(selected?.channel.id).toBe('active-image')
  })

  it('显式 model 由 resolve 路由到对应渠道', async () => {
    const rec: Recorder = { polls: 0, fetches: 0 }
    const mb = createModelbay({
      adapters: [makeImageAdapter(rec)],
      secrets: {},
      fetch: fakeFetch(),
    })
    await mb.generate({
      capability: 'image.generate',
      model: 'test:sunsetting-image',
      input: { prompt: 'x' },
    })
    expect(rec.model).toBe('sunsetting-image')
  })

  it('异步任务的轮询由 core 的 runJob 处理', async () => {
    const rec: Recorder = { polls: 0, fetches: 0 }
    const mb = createModelbay({
      adapters: [makeAsyncAdapter(rec)],
      secrets: {},
      fetch: fakeFetch(),
      maxWaitMs: 5000,
    })
    const outcome = await mb.generate({
      capability: 'video.generate',
      input: { prompt: 'a wave' },
    })
    expect(rec.polls).toBe(2)
    expect(outcome.remoteId).toBe('remote-1')
    expect(outcome.outputs).toEqual([file('https://cdn.example/video.mp4')])
  })

  it('capabilities 聚合去重', () => {
    const mb = createModelbay({
      adapters: [
        makeImageAdapter({ polls: 0, fetches: 0 }),
        makeAsyncAdapter({ polls: 0, fetches: 0 }),
      ],
      secrets: {},
    })
    expect(mb.capabilities()).toEqual(['image.generate', 'video.generate'])
  })

  it('doctor 只报告配置状态，绝不含密钥值', () => {
    const mb = createModelbay({
      adapters: [makeImageAdapter({ polls: 0, fetches: 0 })],
      secrets: { ARK_API_KEY: 'sk-SUPER-SECRET' },
    })
    const report = mb.doctor()
    expect(JSON.stringify(report)).not.toContain('sk-SUPER-SECRET')
    expect(report.entries.find((entry) => entry.platform === 'ark')?.configured).toBe(true)
    expect(report.ok).toBe(true)
  })

  it('已归档（retired）的模型不再支持调用，不发请求', async () => {
    const rec: Recorder = { polls: 0, fetches: 0 }
    const mb = createModelbay({
      adapters: [makeImageAdapter(rec)],
      secrets: {},
      fetch: fakeFetch(),
    })
    await expect(
      mb.generate({
        capability: 'image.generate',
        model: 'test:retired-image',
        input: { prompt: 'x' },
      }),
    ).rejects.toThrow(/已归档/)
    expect(rec.model).toBeUndefined()
  })

  it('自定义 ID 缺少渠道前缀时明确报错', async () => {
    const mb = createModelbay({
      adapters: [makeImageAdapter({ polls: 0, fetches: 0 })],
      secrets: {},
      fetch: fakeFetch(),
    })
    await expect(
      mb.generate({
        capability: 'image.generate',
        model: 'some-custom-id',
        input: { prompt: 'x' },
      }),
    ).rejects.toThrow(/渠道:模型ID/)
  })

  it('没有 active 默认模型时明确报错', async () => {
    const onlySunsetting = defineAdapter({
      id: 'test/none',
      title: 'No Active',
      channels: ['none'],
      models: [declaration('test/only-sunsetting', 'image.generate', 'sunsetting', 'none')],
      async submit() {
        return { state: 'succeeded', outputs: [] }
      },
    })
    const mb = createModelbay({ adapters: [onlySunsetting], secrets: {} })
    await expect(
      mb.generate({ capability: 'image.generate', input: { prompt: 'x' } }),
    ).rejects.toThrow(/active 默认模型/)
  })
})

describe('通过 SDK 选择音频生成渠道', () => {
  it('保留原音频默认值，按模型和原生操作发起无需 prompt 的翻配', async () => {
    const calls: string[] = []
    const signal = new AbortController().signal
    const sdk = createModelbay({
      secrets: { ARK_API_KEY: 'test-key' },
      fetch: async (url, init) => {
        calls.push(String(url))
        expect(init?.signal).toBe(signal)
        expect(JSON.parse(String(init?.body))).toMatchObject({
          model: 'doubao-seed-audio-1-5-261128',
          content: [{ role: 'dubbing_video', video_url: { url: 'tos://bucket/input.mp4' } }],
          dubbing_config: { target_language: 'en' },
        })
        return Response.json({
          content: { audios: [{ url: 'https://example.volces.com/out.wav' }] },
        })
      },
    })
    for (const cap of ['audio.music', 'audio.sfx'] as const)
      expect(sdk.registry.defaultFor(cap)?.channel).toMatchObject({
        channel: 'doubao-speech',
        id: 'seed-audio-1.0',
      })
    const result = await sdk.native({
      op: 'audio-generation',
      model: 'volc/doubao-seed-audio-1-5-261128',
      signal,
      params: {
        dubbing_video: 'tos://bucket/input.mp4',
        dubbing_config: { target_language: 'en' },
      },
    })
    expect(result).toMatchObject({
      state: 'succeeded',
      outputs: [{ kind: 'audio' }, { type: 'json' }],
    })
    expect(calls).toEqual(['https://ark.cn-beijing.volces.com/api/v3/contents/generations'])
  })

  it('原生操作必须由在用模型与所选适配器共同声明，params 无法改道', async () => {
    const adapter = makeImageAdapter({ fetches: 0, polls: 0 })
    const model = 'test:active-image'
    let calls = 0
    adapter.native = async () => {
      calls++
    }
    adapter.models[0]!.native = ['audio-generation']
    adapter.models[2]!.native = ['audio-generation']
    const sdk = createModelbay({ adapters: [adapter], secrets: {} })
    const request = { model, op: 'audio-generation' as const, params: {} }
    await expect(sdk.native(request)).rejects.toMatchObject({ code: 'unavailable' })
    adapter.nativeOperations = ['audio-generation']
    for (const change of [
      { model: 'test:no-such-model' },
      { model: 'test:retired-image' },
      { op: 'raw-request' as const },
      { params: { model: 'another' } },
    ])
      await expect(sdk.native({ ...request, ...change })).rejects.toMatchObject({
        code: 'invalid_input',
      })
    expect(calls).toBe(0)
  })
})
