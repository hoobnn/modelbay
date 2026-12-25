/** 统一入口：用真实适配器启动，只在 fetch 边界截获请求。 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { PLATFORMS, isSelectable } from 'modelbay'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { startUnifiedServer, type StartedUnifiedServer } from '../src/launch'
import type { CallToolResult } from '../src/types'
import { TASKS, TASK_NAMES } from '../src/unified-tools'

// oxlint-disable-next-line typescript/no-explicit-any -- 请求体逐层断言，不值得为每层写类型
type Body = Record<string, any>

const KEYS = {
  ARK_API_KEY: 'k-ark',
  BAILIAN_API_KEY: 'k-bailian',
  MINIMAX_API_KEY: 'k-minimax',
  DOUBAO_API_KEY: 'k-doubao',
  OPENAI_API_KEY: 'k-openai',
  DEEPSEEK_API_KEY: 'k-deepseek',
}

const started: StartedUnifiedServer[] = []
afterEach(() => {
  for (const server of started.splice(0)) server.detach()
  vi.restoreAllMocks()
})

async function start(
  env: Record<string, string> = KEYS,
  reply: (url: string) => Response = () => Response.json({ id: 'task-1' }),
) {
  const captured: { url: string; body: Body }[] = []
  const forms: FormData[] = []
  vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  const server = await startUnifiedServer({
    env,
    input: new PassThrough(),
    output: new PassThrough(),
    fetch: async (url, init) => {
      if (init?.body instanceof FormData) forms.push(init.body)
      captured.push({
        url: String(url),
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
      })
      return reply(String(url))
    },
  })
  started.push(server)
  return {
    captured,
    forms,
    tools: await server.handlers.listTools(),
    call: (name: string, args: Record<string, unknown> = {}) =>
      server.handlers.callTool(name, args),
    /** 只看发出的请求；上游回复不是重点。 */
    request: async (name: string, args: Record<string, unknown>) => {
      const before = captured.length
      let error: unknown
      await server.handlers.callTool(name, args).catch((cause: unknown) => {
        error = cause
      })
      if (captured.length === before) throw error
      return captured[before]!
    },
  }
}

const textOf = (result: CallToolResult) => result.content[0].text
const structured = (result: CallToolResult) => result.structuredContent as Body

describe('统一入口的工具清单', () => {
  it('每种任务只有一个工具，定义里不含模型 ID', async () => {
    const { tools } = await start({ ...KEYS, MODELBAY_MCP_PLATFORM_TOOLS: 'none' })
    expect(tools.map((tool) => tool.name)).toEqual([
      'find_models',
      'describe_model',
      ...TASK_NAMES.map((task) => TASKS[task].tool),
      'list_voices',
      'get_job',
    ])
    const text = JSON.stringify(tools)
    for (const platform of PLATFORMS)
      for (const model of platform.models ?? [])
        for (const ref of model.channels) expect(text).not.toContain(`"${ref.id}"`)
  })

  it('平台工具声明的参数映射都指向通用参数和真实字段', () => {
    for (const platform of PLATFORMS)
      for (const { name, unified, inputSchema } of platform.mcp?.tools ?? []) {
        if (!unified) continue
        const where = `${platform.key}.${name}`
        const common = Object.keys(TASKS[unified.task].properties)
        const fields = Object.keys(inputSchema.properties ?? {})
        for (const key of [
          ...Object.keys(unified.params ?? {}),
          ...Object.keys(unified.notes ?? {}),
        ])
          expect(common, where).toContain(key)
        for (const key of unified.required ?? []) expect(fields, where).toContain(key)
        // 必填的通用参数必须能传到平台
        for (const key of TASKS[unified.task].required)
          expect(key in (unified.params ?? {}) || fields.includes(key), `${where} ${key}`).toBe(
            true,
          )
      }
  })

  it('MODELBAY_MCP_TOOLS 缩小工具范围，保留查找和任务查询', async () => {
    const { tools, call } = await start({ ...KEYS, MODELBAY_MCP_TOOLS: 'generate_image' })
    expect(tools.map((tool) => tool.name)).toEqual([
      'find_models',
      'describe_model',
      'generate_image',
      'get_job',
    ])
    await expect(call('chat', { prompt: '你好' })).rejects.toThrow('未知工具 chat')
  })
})

describe('查找模型', () => {
  it('主渠道里能用通用能力调用的模型都能找到', async () => {
    const { call } = await start()
    const checks = [
      ['image', 'image.generate'],
      ['chat', 'text.chat'],
    ] as const
    for (const [task, capability] of checks) {
      const listed: string[] = []
      for (const platform of PLATFORMS) {
        const models = (platform.models ?? []).filter(
          (model) =>
            isSelectable(model) &&
            model.capabilities.includes(capability) &&
            model.channels.some((ref) => ref.channel === platform.primaryChannel),
        )
        for (const model of models) {
          const id = model.channels.find((ref) => ref.channel === platform.primaryChannel)!.id
          listed.push(`${platform.primaryChannel}:${id}`)
        }
      }
      for (const ref of listed) {
        const detail = structured(await call('describe_model', { model: ref }))
        expect(Object.keys(detail.tools), ref).toContain(TASKS[task].tool)
      }
    }
  })

  it('专用模型只归到自己的任务', async () => {
    const { call } = await start()
    const toolsOf = async (model: string) =>
      Object.keys(structured(await call('describe_model', { model })).tools)
    expect(await toolsOf('bailian:qwen-audio-3.1-asr-flash-filetrans')).toEqual([
      'transcribe_audio',
    ])
    expect(await toolsOf('bailian:happyhorse-1.0-video-edit')).toEqual(['edit_video'])
    expect(await toolsOf('bailian:wan2.2-s2v')).toEqual(['animate_portrait'])
    expect(await toolsOf('bailian:qwen3.7-text-rerank')).toEqual(['rerank'])
    expect(await toolsOf('bailian:cosyvoice-v3-flash')).toEqual([
      'generate_speech',
      'clone_voice',
      'design_voice',
    ])
    expect(await toolsOf('minimax:MiniMax-H3-Image')).toEqual(['generate_image'])
  })

  it('按厂商、能力、时长、分辨率和专属参数筛选', async () => {
    const { call } = await start()
    const refs = async (args: Record<string, unknown>) =>
      textOf(await call('find_models', { limit: 50, ...args }))
        .split('\n')
        .filter((line) => line.includes(' | '))
        .map((line) => line.split(' | ')[0]!)
    expect(await refs({ task: 'image', vendor: '可灵', resolution: '8k' })).toEqual([
      'bailian:kling/kling-v4-image-generation',
    ])
    const long = await refs({ task: 'video', min_duration: 40 })
    expect(long).toContain('bailian:happywan')
    expect(long).not.toContain('minimax:MiniMax-H3')
    expect(await refs({ task: 'video', query: 'hdr' })).toEqual(['bailian:happywan-prime'])
    // 不给 task 也能查，并注明用哪个工具；超出上限的 limit 按上限处理
    const across = textOf(await call('find_models', { query: 'hdr', limit: 500 }))
    expect(across).toMatch(/^bailian:happywan-prime .*用于 generate_video/)
    const frames = await refs({ task: 'video', vendor: 'vidu', features: ['first_last_frame'] })
    expect(frames.length).toBeGreaterThan(0)
    expect(frames.every((ref) => ref.includes('start-end2video'))).toBe(true)
  })

  it('没配密钥的平台不启用，说明缺哪个变量但不带出密钥', async () => {
    const { tools, call } = await start({ OPENAI_API_KEY: 'k-secret' })
    expect(tools.map((tool) => tool.name)).not.toContain('generate_video')
    const overview = textOf(await call('find_models'))
    expect(overview.split('\n')[0]).toBe('已启用的平台：OpenAI（openai）')
    expect(overview).toContain('MINIMAX_API_KEY')
    expect(overview).not.toContain('k-secret')
    const image = textOf(await call('find_models', { task: 'image', vendor: '可灵' }))
    expect(image).toContain('没有符合全部条件的模型')
    expect(image).toMatch(/bailian \d+ 个（缺 .*BAILIAN_API_KEY/)
    await expect(
      call('generate_image', { model: 'minimax:image-01', prompt: '猫' }),
    ).rejects.toThrow('没有可用的模型')
  })
})

describe('调用平台', () => {
  it.each([
    [
      'ark:doubao-seedream-5-5-261028',
      { size: '1536x2720' },
      { resolution: '2k', aspect_ratio: '9:16' },
    ],
    [
      'minimax:MiniMax-H3-Image',
      { area: '2K', aspect_ratio: '9:16', n: 2 },
      { resolution: '2K', aspect_ratio: '9:16', count: 2 },
    ],
    [
      'bailian:qwen-image-3.0-pro',
      { parameters: { size: '1536*2720', n: 2 } },
      { resolution: '2K', aspect_ratio: '9:16', count: 2 },
    ],
    [
      'openai:gpt-image-2.6-sunburst',
      { size: '864x1536', n: 2 },
      { aspect_ratio: '9:16', count: 2 },
    ],
  ])('generate_image 的通用参数换成各平台字段：%s', async (model, body, args) => {
    const { request } = await start()
    expect(
      (await request('generate_image', { model, prompt: '海报', ...args })).body,
    ).toMatchObject(body)
  })

  it('generate_video、generate_speech、clone_voice 走到所选平台', async () => {
    const { request } = await start()
    const video = await request('generate_video', {
      model: 'minimax:MiniMax-H3',
      prompt: '咖啡',
      duration: 10,
      aspect_ratio: '9:16',
      resolution: '2k',
    })
    expect(video.url).toContain('minimax')
    expect(video.body).toMatchObject({ duration: 10, ratio: '9:16', resolution: '2K' })
    const speech = await request('generate_speech', {
      model: 'minimax:speech-2.8-hd',
      text: '你好',
      voice: 'v-1',
      speed: 1.2,
      options: { emotion: 'happy' },
    })
    expect(speech.body.voice_setting).toMatchObject({
      voice_id: 'v-1',
      speed: 1.2,
      emotion: 'happy',
    })
    const clone = await request('clone_voice', {
      model: 'bailian:cosyvoice-v3-flash',
      audio: 'https://x.test/a.wav',
      voice: 'demo',
    })
    expect(clone.body.input).toMatchObject({ target_model: 'cosyvoice-v3-flash', prefix: 'demo' })
  })

  it.each([
    ['generate_image', { prompt: '猫' }, /需要 model/],
    ['generate_image', { model: 'ark:nope', prompt: '猫' }, /没有可用的模型 ark:nope/],
    [
      'generate_image',
      { model: 'openai:gpt-image-2.6-sunburst', prompt: '猫', size: '1024x1024' },
      /没有参数 size.*options/,
    ],
    [
      'generate_image',
      { model: 'openai:gpt-image-2.6-sunburst', prompt: '猫', resolution: '2K' },
      /没有分辨率档位.*options\.size/,
    ],
    [
      'generate_image',
      { model: 'ark:doubao-seedream-5-5-261028', prompt: '猫', aspect_ratio: '5:1' },
      /不支持画幅 5:1/,
    ],
    [
      'generate_video',
      {
        model: 'bailian:kling/kling-v4-video-generation',
        prompt: '海',
        options: { dynamic_range: 'hdr' },
      },
      /没有专属参数 dynamic_range/,
    ],
    [
      'generate_video',
      { model: 'bailian:pixverse/pixverse-c1-t2v', prompt: '海', duration: 60 },
      /时长须为/,
    ],
    ['generate_video', { model: 'minimax:MiniMax-H3', prompt: '海', seed: 1 }, /不支持参数 seed/],
    [
      'generate_audio',
      { model: 'doubao-speech:seed-audio-1.0', prompt: '雷雨' },
      /需要 options\.kind/,
    ],
    [
      'generate_speech',
      { model: 'minimax:speech-2.8-hd', text: '你好', options: { emotion: '高兴' } },
      /options 不符合要求/,
    ],
    ['chat', { model: 'minimax:speech-2.8-hd', prompt: '你好' }, /不支持 chat/],
  ])('%s 参数不合适时不提交 %j', async (name, args, message) => {
    const { call, captured } = await start()
    await expect(call(name, args)).rejects.toThrow(message)
    expect(captured).toHaveLength(0)
  })

  it('百炼的音频任务按模型选工具，音乐的参考音频和歌词都送到', async () => {
    const { request } = await start({
      ...KEYS,
      BAILIAN_BASE_URL: 'https://ws-1.cn-beijing.maas.aliyuncs.com',
    })
    const music = await request('generate_audio', {
      model: 'bailian:happyshrimp-2.0',
      prompt: '把音频1改成民谣',
      reference_audios: ['https://x.test/a.mp3'],
      options: { lyrics: '你好', enable_aigc_watermark: false },
    })
    expect(music.url).toContain('/music-generation/music-synthesis')
    expect(music.body).toEqual({
      model: 'happyshrimp-2.0',
      input: {
        prompt: '把音频1改成民谣',
        lyrics: '你好',
        ref_audios: [{ url: 'https://x.test/a.mp3' }],
      },
      parameters: { enable_aigc_watermark: false },
    })
  })

  it('MODELBAY_MCP_DEFAULT_MODELS 让 model 可省略，无效的设置忽略', async () => {
    const { tools, request, call } = await start({
      ...KEYS,
      MODELBAY_MCP_DEFAULT_MODELS: 'image=minimax:MiniMax-H3-Image,video=ark:nope',
    })
    const schema = (name: string) => tools.find((tool) => tool.name === name)!.inputSchema
    expect(schema('generate_image').required).toEqual(['prompt'])
    expect(schema('generate_video').required).toContain('model')
    expect((await request('generate_image', { prompt: '猫' })).body.model).toBe('MiniMax-H3-Image')
    await expect(call('generate_video', { prompt: '猫' })).rejects.toThrow('需要 model')
  })
})

describe('异步任务', () => {
  const reply = (url: string) =>
    url.endsWith('/task-1')
      ? Response.json({ id: 'task-1', status: 'running' })
      : Response.json({ id: 'task-1' })

  it('job_id 带渠道，重新连接后仍能查到原平台', async () => {
    const first = await start(KEYS, reply)
    const submitted = structured(
      await first.call('generate_video', { model: 'ark:doubao-seedance-2-5-260628', prompt: '海' }),
    )
    expect(submitted).toMatchObject({ job_id: 'ark:task-1', job_state: 'running' })
    expect(structured(await first.call('get_job')).jobs).toMatchObject([{ job_id: 'ark:task-1' }])

    const second = await start(KEYS, reply)
    const polled = structured(await second.call('get_job', { job_id: 'ark:task-1' }))
    expect(polled).toMatchObject({ job_id: 'ark:task-1', job_state: 'running' })
    expect(second.captured).toHaveLength(1)
    expect(second.captured[0]!.url).toContain('volces.com')
    await expect(second.call('get_job', { job_id: 'task-1' })).rejects.toThrow('渠道前缀')
  })
})

describe('平台专属工具', () => {
  const names = (tools: { name: string }[]) => tools.map((tool) => tool.name)

  it('默认提供业务工具；会删改数据的只在总览里说明', async () => {
    const { tools, call, request } = await start()
    expect(names(tools)).toEqual(
      expect.arrayContaining([
        'doubao_speech_generate_podcast',
        'doubao_speech_translate_text',
        'minimax_regenerate_video',
        'deepseek_recognize_document',
      ]),
    )
    expect(
      names(tools).filter((name) =>
        /delete|word_table|create_response|deepseek_upload|\w_(list|get)_voice|fim/.test(name),
      ),
    ).toEqual([])
    expect(textOf(await call('find_models'))).toContain(
      'minimax.delete_video_task（management 组）',
    )
    const { url } = await request('doubao_speech_translate_text', {
      texts: ['你好'],
      target_language: 'en',
    })
    expect(url).toContain('bytedance.com')
  })

  it('MODELBAY_MCP_PLATFORM_TOOLS 缩小范围，none 全部不提供', async () => {
    const none = await start({ ...KEYS, MODELBAY_MCP_PLATFORM_TOOLS: 'none' })
    expect(names(none.tools).at(-1)).toBe('get_job')
    expect(textOf(await none.call('find_models'))).toContain('doubao-speech.generate_podcast')
    const one = await start({ ...KEYS, MODELBAY_MCP_PLATFORM_TOOLS: 'minimax.regenerate_video' })
    expect(names(one.tools).at(-1)).toBe('minimax_regenerate_video')
  })

  it('管理工具打开后接受带渠道前缀的任务 ID', async () => {
    const { request } = await start({ ...KEYS, MODELBAY_MCP_GROUPS: 'core,management' })
    const { url } = await request('minimax_delete_video_task', { task_id: 'minimax:task-1' })
    expect(url).toMatch(/\/v2\/video_generation\/task-1$/)
  })
})

describe('音色查询', () => {
  const voices = (url: string, minimax = [{ voice_id: 'mine' }]) =>
    url.includes('minimax')
      ? Response.json({
          system_voice: [{ voice_id: 'preset' }],
          voice_cloning: minimax,
          base_resp: { status_code: 0 },
        })
      : url.includes('dashscope')
        ? Response.json({ output: { voice_list: [{ voice_id: 'cosy-1' }] } })
        : Response.json({ code: 0, data: { status: 2 } })

  it('一次查询全部平台，只列账号自己的音色；不能列出的平台说明原因', async () => {
    const { call } = await start(KEYS, voices)
    const { platforms } = structured(await call('list_voices'))
    expect(platforms).toHaveLength(3)
    expect(platforms).toEqual(
      expect.arrayContaining(
        [
          { platform: 'bailian', total: 1, voices: [{ voice_id: 'cosy-1' }] },
          {
            platform: 'minimax',
            total: 1,
            voices: [{ voice_id: 'mine', source: 'voice_cloning' }],
          },
          { platform: 'doubao-speech', error: expect.stringContaining('请传 voice') },
        ].map((item) => expect.objectContaining(item)),
      ),
    )
    await expect(call('list_voices', { platform: 'doubao-speech' })).rejects.toThrow('请传 voice')
  })

  it('按 ID 查询：有详情接口的直接查，没有的从列表里找', async () => {
    const { request, call } = await start(KEYS, voices)
    const bailian = await request('list_voices', { platform: 'bailian', voice: 'cosy-1' })
    expect(bailian.body.input).toEqual({ action: 'query_voice', voice_id: 'cosy-1' })
    const doubao = await request('list_voices', { platform: 'doubao-speech', voice: 'S_1' })
    expect(doubao.body).toEqual({ speaker_id: 'S_1' })
    expect(
      structured(await call('list_voices', { platform: 'minimax', voice: 'mine' })).platforms,
    ).toMatchObject([{ voice: { voice_id: 'mine' } }])
    await expect(call('list_voices', { platform: 'minimax', voice: 'nope' })).rejects.toThrow(
      '没有找到音色 nope',
    )
  })

  it('满页时继续翻页，limit 只影响列出的个数', async () => {
    let page = 0
    const { call, captured } = await start(KEYS, () =>
      Response.json({
        output: {
          voice_list: Array.from({ length: page++ ? 3 : 100 }, (_, i) => ({ voice_id: `v${i}` })),
        },
      }),
    )
    const { platforms } = structured(await call('list_voices', { platform: 'bailian', limit: 5 }))
    expect(platforms[0].total).toBe(103)
    expect(platforms[0].voices).toHaveLength(5)
    expect(captured.map(({ body }) => body.input.page_index)).toEqual([0, 1])
  })
})

describe('DeepSeek 独立语音服务', () => {
  it('并入通用的配音和转写，接受本地文件', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'modelbay-'))
    try {
      const { call, request, forms } = await start(KEYS, (url) =>
        url.endsWith('/tts')
          ? new Response(new Uint8Array([1, 2, 3]))
          : Response.json({ text: '你好', duration: 1 }),
      )
      const spoken = await request('generate_speech', {
        model: 'deepseek:speech',
        text: '你好',
        voice: 'tide',
        wait: 30,
      })
      expect(spoken.body).toEqual({ text: '你好', voice_id: 'tide' })
      const saved = structured(
        await call('generate_speech', { model: 'deepseek:speech', text: '你好', out_dir: dir }),
      )
      expect(saved.outputs[0].path).toContain(dir)

      const audio = join(dir, 'sample.wav')
      await writeFile(audio, 'RIFF')
      expect(
        textOf(await call('transcribe_audio', { model: 'deepseek:transcribe', audio })),
      ).toContain('你好')
      const uploaded = forms.at(-1)!.get('file') as File
      expect([uploaded.name, await uploaded.text()]).toEqual(['sample.wav', 'RIFF'])
    } finally {
      await rm(dir, { recursive: true })
    }
  })
})
