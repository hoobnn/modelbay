import { describe, expect, it, vi } from 'vite-plus/test'
import { arkAdapter, arkPlanAdapter, createArkAdapter, models } from '../src/index'
import { fakeContext, fixture, jsonResponse } from './helpers'

const id = 'doubao-seed-audio-1-5-261128'
const model = `ark:${id}`
const op = 'audio-generation'
const host = 'https://example.tos-cn-beijing.volces.com'
const audio = `${host}/audio.wav`
const video = 'tos://bucket/video.mp4'
const dub = { dubbing_video: video, dubbing_config: { target_language: 'zh' } }
const subtitle = { format: 'srt', url: 'tos://bucket/dialogue.srt' }
const reply = { content: { audios: [{ url: audio }] } }
const invalid = { code: 'invalid_input' }

// 2026-12-18 在方舟按量接口实测，素材来自官方教程。响应中的请求 ID、对象路径和签名已脱敏。
function recorded(name: string) {
  const { request, response } = fixture(`audio-${name}`)
  const { ctx, fetch, body } = fakeContext([jsonResponse(response.body, response.status)], {
    secret: { ARK_API_KEY: 'test-key' },
  })
  function checkRequest() {
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe(request.url)
    expect(init?.method).toBe(request.method)
    expect(init?.headers).toEqual({ ...request.headers, Authorization: 'Bearer test-key' })
    expect(body()).toEqual(request.body)
  }
  return { ctx, checkRequest }
}

describe('Seed Audio 1.5 同步接口', () => {
  it('文生音效只发一次，不把请求 ID 当成异步任务', async () => {
    const { ctx, checkRequest } = recorded('text')
    const result = await arkAdapter.submit(
      {
        model,
        capability: 'audio.sfx',
        input: {
          prompt: '生成 4 秒环境音效。小雨轻轻落在树叶上，远处一声清脆鸟鸣。无音乐，无人声。',
          extra: { output_format: 'wav', audio_config: { sample_rate: 24000 } },
        },
      },
      ctx,
    )
    checkRequest()
    expect(result).toMatchObject({
      state: 'succeeded',
      usage: { seconds: 4 },
      outputs: [
        { type: 'file', kind: 'audio', mime: 'audio/wav' },
        { type: 'json', value: { model: id, audio_config: { sample_rate: 24000 } } },
      ],
    })
    expect(result).not.toHaveProperty('remoteId')
  })

  it('参考生成保留两种字幕，计费时长与后处理时长分开', async () => {
    const { ctx, checkRequest } = recorded('reference')
    const result = await arkAdapter.native!(
      op,
      {
        prompt:
          '约 5 秒，参考音频1的语气，清晰地用普通话读出：“清晨的海边，阳光照在白色的帆船上。”',
        reference_audios: [
          'https://arkdocs.tos-cn-beijing.volces.com/files/audio-generation/seed-audio-1-5-tav2a-reference-audio.wav',
        ],
        include: ['subtitles.srt', 'subtitles.jsonl'],
        output_format: 'mp3',
      },
      ctx,
    )
    checkRequest()
    expect(result).toMatchObject({
      usage: { seconds: 4.36 },
      outputs: [
        { kind: 'audio', mime: 'audio/mpeg' },
        { kind: 'subtitle', name: 'subtitles.srt' },
        { kind: 'subtitle', name: 'subtitles.jsonl' },
        { type: 'json', value: { usage: { final_duration_ms: 4185 } } },
      ],
    })
  })

  it('分轨保留人声和复合轨的描述、文件名与合计时长', async () => {
    const { ctx, checkRequest } = recorded('separate')
    const result = await arkAdapter.native!(
      op,
      {
        model,
        prompt: '将人声单独分离为一轨，将背景音乐与音效合并输出为另一轨。',
        separate_audio:
          'https://arkdocs.tos-cn-beijing.volces.com/audio/audio-generation/seed-audio-1-5-separate-zh-ac47febb38b0-input.wav',
        output_format: 'wav',
      },
      ctx,
    )
    checkRequest()
    expect(result).toMatchObject({
      usage: { seconds: 54 },
      outputs: [
        { name: 'audio-1.wav', role: 'speaker', description: '人声' },
        { name: 'audio-2.wav', role: 'composite', description: '背景音乐与音效' },
        { type: 'json' },
      ],
    })
  })

  it('翻配只发视频，不补空提示词，区分原文与译文字幕', async () => {
    const { ctx, checkRequest } = recorded('dub')
    const result = await arkAdapter.native!(
      op,
      {
        model,
        dubbing_video:
          'https://arkdocs.tos-cn-beijing.volces.com/videos/audio-generation/seed-audio-1-5-dubbing-input-en.mp4',
        dubbing_config: { target_language: 'zh', dialogue_enhancement: 'low' },
        include: [
          'video_url',
          'subtitles.srt',
          'subtitles.jsonl',
          'subtitles_source.srt',
          'subtitles_source.jsonl',
        ],
        output_format: 'mp3',
      },
      ctx,
    )
    checkRequest()
    expect(result).toMatchObject({
      outputs: [
        { kind: 'audio', mime: 'audio/mpeg' },
        { kind: 'video', name: 'video.mp4' },
        { role: 'subtitles', name: 'subtitles.srt' },
        { role: 'subtitles', name: 'subtitles.jsonl' },
        { role: 'subtitles_source', name: 'subtitles_source.srt' },
        { role: 'subtitles_source', name: 'subtitles_source.jsonl' },
        { type: 'json' },
      ],
    })
  })
})

describe('Seed Audio 输入与输出', () => {
  it('按调用顺序传入不同来源的音色和音频，再上传本地视频', async () => {
    const uploadVideo = vi.fn(async () => 'https://example.com/v.mov?sig=1')
    const adapter = createArkAdapter(models, { uploadVideo })
    const { ctx, body } = fakeContext(
      [{ content: { ...reply.content, video_url: `${host}/movie.mov` } }],
      {
        assets: {
          load: async (path) => ({
            data: new Uint8Array([1, 2, 3]),
            mime: path.endsWith('.mov') ? 'video/quicktime' : 'audio/mpeg',
          }),
        },
      },
    )
    const refs = [
      'speaker://voice',
      audio,
      'a.mp3',
      'file://file-v-ab',
      'data:audio/x-wav;base64,AQ==',
      audio,
    ]
    const config = { sample_rate: 48000, pitch_rate: -12, loudness_rate: 100, speech_rate: -50 }
    const result = await adapter.native!(
      op,
      {
        prompt: '配乐',
        reference_audios: refs,
        reference_video: 'v.mov',
        output_format: 'ogg_opus',
        audio_config: config,
        watermark: true,
        include: ['video_url'],
      },
      ctx,
    )
    expect(uploadVideo).toHaveBeenCalledTimes(1)
    expect(body()).toEqual({
      model: id,
      output_format: 'ogg_opus',
      audio_config: config,
      watermark: true,
      include: ['video_url'],
      content: [
        { type: 'text', text: '配乐' },
        ...[
          refs[0],
          audio,
          'data:audio/mp3;base64,AQID',
          refs[3],
          'data:audio/wav;base64,AQ==',
          audio,
        ].map((url) => ({ type: 'audio_url', role: 'reference_audio', audio_url: { url } })),
        {
          type: 'video_url',
          role: 'reference_video',
          video_url: { url: 'https://example.com/v.mov?sig=1' },
        },
      ],
    })
    expect(result).toMatchObject({
      outputs: [
        { mime: 'audio/ogg', name: 'audio-1.ogg' },
        { mime: 'video/quicktime', name: 'video.mov' },
        { type: 'json' },
      ],
    })
  })

  it('参考图用 Data URI，提示词按 Unicode 字符计数', async () => {
    const { ctx, body } = fakeContext([reply])
    const prompt = '🎻'.repeat(10000)
    const image = 'data:image/png;base64,AA=='
    await arkAdapter.submit(
      { model, capability: 'audio.music', input: { prompt, extra: { reference_image: image } } },
      ctx,
    )
    expect(body().content).toEqual([
      { type: 'text', text: prompt },
      { type: 'image_url', role: 'reference_image', image_url: { url: image } },
    ])
    await expect(arkAdapter.native!(op, { prompt: prompt + '多' }, ctx)).rejects.toMatchObject(
      invalid,
    )
  })

  it('外部字幕翻配未返回字幕仍成功，术语词与热词原样传给自动翻译', async () => {
    const { ctx, body } = fakeContext([reply, reply])
    const first = { target_language: 'pt-BR', custom_subtitle: subtitle }
    const second = {
      target_language: 'es-ES',
      glossaries: [{ source: '方舟', target: 'Ark' }, { source: 'Modelbay' }],
    }
    const result = await arkAdapter.native!(
      op,
      { ...dub, dubbing_config: first, output_format: 'pcm', include: ['subtitles.srt'] },
      ctx,
    )
    expect(result).toMatchObject({ outputs: [{ mime: 'audio/pcm' }, { type: 'json' }] })
    expect(body().dubbing_config).toEqual(first)
    await arkAdapter.native!(op, { ...dub, dubbing_config: second }, ctx)
    expect(body(1).dubbing_config).toEqual(second)
  })

  it('分轨与参考素材分别执行时长限制，视频先校验再上传', async () => {
    const uploadVideo = vi.fn(async () => video)
    const adapter = createArkAdapter(models, { uploadVideo })
    const { ctx, fetch } = fakeContext([reply])
    const data = new Uint8Array([1, 2, 3])
    ctx.files = {
      read: async ({ kind }) =>
        kind === 'audio'
          ? { data, mime: 'audio/wav', duration: 90 }
          : { data, mime: 'video/mp4', duration: 20, width: 1920, height: 1080, frameRate: 70 },
    }
    const prompt = '分离背景音'
    await adapter.native!(op, { prompt, separate_audio: 'local.wav' }, ctx)
    await expect(
      adapter.native!(op, { prompt, reference_audios: ['local.wav'] }, ctx),
    ).rejects.toMatchObject(invalid)
    await expect(
      adapter.native!(op, { prompt, reference_video: 'bad.mp4' }, ctx),
    ).rejects.toMatchObject(invalid)
    expect(uploadVideo).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('使用声明中的请求体上限，按 UTF-8 字节数判断', async () => {
    const definition = models.find((m) => m.id === id)!
    const adapter = createArkAdapter([
      { ...definition, limits: { ...definition.limits, requestMaxMB: 128 / 1024 / 1024 } },
    ])
    const { ctx, fetch } = fakeContext()
    await expect(adapter.native!(op, { prompt: '雨'.repeat(30) }, ctx)).rejects.toThrow(/请求体/)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('冲突任务和错误参数在上传或联网前拒绝', async () => {
    const uploadVideo = vi.fn(async () => video)
    const adapter = createArkAdapter(models, { uploadVideo })
    const { ctx, fetch } = fakeContext()
    const prompt = '雨声'
    const separate_audio = audio
    const reference_audios = [audio]
    const reference_image = 'https://example.com/x.png'
    const glossary = { source: '方舟', target: 'Ark' }
    const invalidInputs = [
      {},
      { prompt: ' ' },
      { prompt, voice: 'unknown' },
      { prompt, content: [] },
      { prompt, reference_image, reference_audios },
      { prompt, reference_image, reference_video: video },
      { prompt, reference_audios, separate_audio },
      { ...dub, reference_audios },
      { ...dub, separate_audio },
      { ...dub, prompt: '' },
      { prompt, reference_audios: [] },
      { prompt, reference_audios: Array(7).fill(audio) },
      { prompt, reference_audios: [5] },
      { prompt, reference_audios: [' '] },
      { prompt, separate_audio: 'speaker://a' },
      { prompt, separate_audio: 'file://file-v-1' },
      { prompt, reference_image: 'data:audio/wav;base64,AQ==' },
      { prompt, reference_image: 'data:image/jpeg;base64,ad!' },
      { prompt, separate_audio: 'data:audio/ogg;base64,AA==' },
      { prompt, reference_video: 'data:video/mp4;base64,AAAA' },
      { prompt, separate_audio: 'tos://bucket/a.wav' },
      { prompt, reference_video: 'tos://bucket' },
      { prompt, separate_audio: 'ftp://example.org/s.mp3' },
      { prompt, reference_image: 'https://name:pw@host/x.jpg' },
      { prompt, output_format: 'flac' },
      { prompt, output_format: 'ogg_opus', audio_config: { sample_rate: 44100 } },
      { prompt, audio_config: { pitch_rate: 13 } },
      { prompt, audio_config: { sample_rate: 96000 } },
      { prompt, audio_config: { loudness_rate: 1.5 } },
      { prompt, audio_config: { typo: 1 } },
      { prompt, include: ['video_url'] },
      { prompt, include: ['subtitles_source.srt'] },
      { prompt, include: ['unknown'] },
      { prompt, separate_audio, include: ['subtitles.srt'] },
      { prompt, separate_audio, audio_config: { speech_rate: 0 } },
      { ...dub, audio_config: { pitch_rate: 1 } },
      { prompt, dubbing_config: dub.dubbing_config },
      { dubbing_video: video },
      { ...dub, dubbing_config: {} },
      { ...dub, dubbing_config: { target_language: 'es' } },
      ...[
        { glossaries: Array(21).fill(glossary) },
        { glossaries: [{ source: 'a b c d e f' }] },
        { glossaries: [{ target: 'Ark' }] },
        { glossaries: [{ source: 'x'.repeat(51) }] },
        { custom_subtitle: subtitle, glossaries: [glossary] },
        { custom_subtitle: { ...subtitle, url: 'my.srt' } },
        { custom_subtitle: { ...subtitle, format: 'vtt' } },
      ].map((extra) => ({
        dubbing_video: 'local.mp4',
        dubbing_config: { target_language: 'zh', ...extra },
      })),
    ]
    for (const params of invalidInputs)
      await expect(adapter.native!(op, params, ctx), JSON.stringify(params)).rejects.toMatchObject(
        invalid,
      )
    expect(uploadVideo).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([undefined, 'ark-plan:doubao-seed-audio-1.5', 'doubao-seed-audio-1.5', id])(
    '套餐渠道用套餐密钥、地址和模型 ID：%s',
    async (ref) => {
      const { ctx, fetch, body } = fakeContext([reply], {
        secret: { ARK_AGENT_PLAN_API_KEY: 'plan-key' },
      })
      const dubbing_config = { target_language: 'zh', loudness_mode: 'adaptive' }
      await arkPlanAdapter.native!(op, { ...dub, dubbing_config, model: ref }, ctx)
      const [url, init] = fetch.mock.calls[0]!
      expect(url).toBe('https://ark.cn-beijing.volces.com/api/plan/v3/contents/generations')
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer plan-key' })
      expect(body()).toMatchObject({ model: 'doubao-seed-audio-1.5', dubbing_config })
    },
  )

  it('渠道不符、无密钥、跨模型或覆盖字段的请求均不提交', async () => {
    const { ctx, fetch } = fakeContext([])
    const prompt = '风声'
    await expect(arkPlanAdapter.native!(op, { model, prompt }, ctx)).rejects.toMatchObject(invalid)
    const noApi = fakeContext([], { secret: { ARK_AGENT_PLAN_API_KEY: 'plan' } })
    await expect(arkAdapter.native!(op, { prompt }, noApi.ctx)).rejects.toMatchObject({
      code: 'auth',
    })
    for (const wrong of ['ark-plan:' + id, 'missing', 'ark:deepseek-v4-1-flash-261214'])
      await expect(arkAdapter.native!(op, { model: wrong, prompt }, ctx)).rejects.toMatchObject(
        invalid,
      )
    for (const input of [
      { prompt, duration: 1 },
      { prompt, extra: { model: 'override' } },
      { prompt, extra: { prompt: 'override' } },
    ])
      await expect(
        arkAdapter.submit({ model, capability: 'audio.music', input }, ctx),
      ).rejects.toMatchObject(invalid)
    expect(noApi.fetch).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('异常响应不丢失错误，也不重复提交或下载非方舟产物', async () => {
    for (const bad of [
      { content: { audios: [] } },
      { content: { audios: [{ url: 'https://example.org/x.wav' }] } },
      { content: { ...reply.content, video_url: 'http://test.volces.com/file.mp4' } },
      {
        content: {
          ...reply.content,
          subtitles: [{ format: 'srt', url: 'https://user@test.volces.com/x' }],
        },
      },
      { content: { ...reply.content, subtitles: [{ format: 'html', url: audio }] } },
      { error: { code: 'InvalidParameter', message: 'invalid test-secret' } },
      jsonResponse({ error: { message: 'test-secret' } }, 503),
      new Error('connection lost'),
    ]) {
      const { ctx, fetch } = fakeContext([bad])
      const result = arkAdapter.native!(op, { prompt: '雨' }, ctx)
      await expect(result).rejects.toMatchObject({
        retryable: false,
        message: expect.not.stringContaining('test-secret'),
      })
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  })
})
