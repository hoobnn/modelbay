import { describe, expect, it } from 'vite-plus/test'
import { ProviderError } from '@modelbay/core'
import {
  BAILIAN_NATIVE_OPERATIONS,
  digitalHumanLipsync,
  editVideo,
  EMBED_MULTIMODAL_PATH,
  nativeOperationSchemas,
  rerank,
  runBailianNative,
  textEmbed,
} from '../src/native'
import { fakeContext, fixture } from './helpers'
import { all } from '../src/models/index'

const models = all

describe('native operation declarations', () => {
  it('declares a schema for every exposed operation', () => {
    const schemas = nativeOperationSchemas(models)
    expect(Object.keys(schemas).sort()).toEqual([...BAILIAN_NATIVE_OPERATIONS].sort())
    expect(schemas.rerank?.required).toContain('query')
    expect(schemas['text-embed']?.type).toBe('object')
  })
})

describe('rerank (recorded fixture)', () => {
  it('builds the native rerank body and normalizes results', async () => {
    const f = fixture('rerank')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await rerank(
      {
        model: 'qwen3.7-text-rerank',
        query: 'apple',
        documents: ['苹果', '香蕉'],
        top_n: 2,
        return_documents: false,
      },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect(result.results).toHaveLength(1)
  })
  it('validates query, documents and top_n', async () => {
    const { ctx } = fakeContext([])
    await expect(rerank({ query: '', documents: ['a'] }, ctx, models)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    await expect(rerank({ query: 'q', documents: [] }, ctx, models)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    await expect(
      rerank({ query: 'q', documents: ['a'], top_n: 5 }, ctx, models),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
  })
})

describe('textEmbed (recorded fixture)', () => {
  it('builds the compatible embeddings body', async () => {
    const f = fixture('text-embed')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await textEmbed({ texts: ['你好'], dimensions: 1024 }, ctx, models)
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect(result).toMatchObject({
      model: 'text-embedding-v4',
      data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }],
      request_id: 'req-embed-1',
      usage: { prompt_tokens: 2 },
    })
  })
  it('does not retry malformed vectors or accept simultaneous text and multimodal batches', async () => {
    const { ctx, calls } = fakeContext([{ data: [{ embedding: ['bad'] }] }])
    await expect(
      textEmbed({ texts: ['a', 'b'], contents: [{ text: 'c' }] }, ctx, models),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(calls()).toHaveLength(0)
    await expect(textEmbed({ texts: ['a'] }, ctx, models)).rejects.toMatchObject({
      code: 'unknown',
      outcome: 'unknown',
      retryable: false,
    })
    expect(calls()).toHaveLength(1)
  })
  it('routes multimodal contents to the multimodal endpoint', async () => {
    const { ctx, calls } = fakeContext([{ data: [], usage: {} }])
    await textEmbed(
      { model: 'qwen3-vl-embedding', contents: [{ text: 'a' }], dimensions: 512 },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toContain(EMBED_MULTIMODAL_PATH)
    expect((calls()[0]!.body as Record<string, unknown>).parameters).toEqual({ dimension: 512 })
  })
  it('requires exactly one of texts/contents and rejects protected parameters', async () => {
    const { ctx } = fakeContext([])
    await expect(textEmbed({}, ctx, models)).rejects.toMatchObject({ code: 'invalid_input' })
    // 多模态向量化要显式指定模型
    await expect(textEmbed({ contents: [{ text: 'a' }] }, ctx, models)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    await expect(
      textEmbed({ texts: ['a'], contents: [{ text: 'a' }] }, ctx, models),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      textEmbed({ texts: ['a'], parameters: { model: 'x' } }, ctx, models),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })
})

describe('digitalHumanLipsync (recorded fixture)', () => {
  it('submits an async portrait task', async () => {
    const f = fixture('portrait')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await digitalHumanLipsync(
      {
        model: 'wan2.2-s2v',
        image_url: 'https://example.com/face.png',
        audio_url: 'https://example.com/voice.wav',
      },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect(calls()[0]?.headers).toMatchObject({
      'X-DashScope-Async': 'enable',
      'X-DashScope-OssResourceResolve': 'enable',
    })
    expect(result).toEqual({
      job_id: 'portrait-1',
      task_id: 'portrait-1',
      request_id: 'req-portrait-1',
    })
  })
  it('rejects missing urls, bad resolution and data URIs', async () => {
    const { ctx } = fakeContext([])
    await expect(
      digitalHumanLipsync({ image_url: 'https://x' }, ctx, models),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
    await expect(
      digitalHumanLipsync(
        { image_url: 'https://x', audio_url: 'https://y', resolution: '4K' },
        ctx,
        models,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      digitalHumanLipsync(
        { image_url: 'data:image/png;base64,AA', audio_url: 'https://y' },
        ctx,
        models,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })
  it('没有默认模型时在联网前提示显式指定', async () => {
    const { ctx, calls } = fakeContext([])
    await expect(
      digitalHumanLipsync(
        { image_url: 'https://x/f.png', audio_url: 'https://x/a.wav' },
        ctx,
        models,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input', message: expect.stringContaining('model') })
    expect(calls()).toHaveLength(0)
  })
})

describe('runBailianNative dispatch (TTS / ASR / voice / embedding)', () => {
  it('qwen-audio-tts -> SpeechSynthesizer', async () => {
    const f = fixture('tts-synthesizer')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await runBailianNative(
      'qwen-audio-tts',
      {
        model: 'qwen-audio-3.1-tts-flash',
        text: '你好，世界。',
        voice: 'qwen-audio-3.1-tts-flash-custom',
        instructions: '用温柔的语气',
        language: 'zh',
      },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect((result as { url: string }).url).toBe('https://example.com/tts.wav')
  })
  it('asr -> compatible chat/completions', async () => {
    const f = fixture('asr-success')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await runBailianNative(
      'asr',
      {
        audio: 'https://example.com/a.wav',
        model: 'qwen3-asr-flash',
        context: '会议录音',
        language: 'zh',
        itn: true,
      },
      ctx,
      models,
    )
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect((result as { text: string }).text).toBe('今天讨论模型迁移。')
  })
  it('voice-clone -> enrollment create_voice', async () => {
    const f = fixture('voice-clone')
    const { ctx, calls } = fakeContext([f.response.body])
    const result = await runBailianNative(
      'voice-clone',
      {
        audio: 'https://example.com/sample.wav',
        target_model: 'qwen-audio-3.0-tts-flash',
        prefix: 'custom',
        language: 'zh',
      },
      ctx,
      models,
    )
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect((result as { voiceId: string }).voiceId).toContain('custom')
  })
  it('voice-design -> enrollment create_voice with preview', async () => {
    const f = fixture('voice-design')
    const { ctx, calls } = fakeContext([f.response.body])
    await runBailianNative(
      'voice-design',
      {
        voice_prompt: '三十岁左右的男声，低沉温和',
        preview_text: '你好，欢迎收听今天的节目，我是主持人。',
        target_model: 'qwen-audio-3.1-tts-flash',
        prefix: 'custom',
      },
      ctx,
      models,
    )
    expect(calls()[0]?.body).toEqual(f.request.body)
  })
  it('voice-list and voice-query', async () => {
    const lf = fixture('voice-list')
    const l = fakeContext([lf.response.body])
    const listed = await runBailianNative('voice-list', { prefix: 'custom' }, l.ctx, models)
    expect((listed as { voices: unknown[] }).voices).toHaveLength(2)
    const qf = fixture('voice-query')
    const q = fakeContext([qf.response.body])
    const got = await runBailianNative('voice-query', { voice_id: 'v1' }, q.ctx, models)
    expect((got as { voiceId: string }).voiceId).toBe('v1')
  })
  it('rerank, text-embed and digital-human-lipsync dispatch', async () => {
    const r = fakeContext([fixture('rerank').response.body])
    await expect(
      runBailianNative(
        'rerank',
        { query: 'apple', documents: ['苹果', '香蕉'], top_n: 2 },
        r.ctx,
        models,
      ),
    ).resolves.toBeDefined()
    const e = fakeContext([fixture('text-embed').response.body])
    await expect(
      runBailianNative('text-embed', { texts: ['你好'], dimensions: 1024 }, e.ctx, models),
    ).resolves.toBeDefined()
    const p = fakeContext([fixture('portrait').response.body])
    await expect(
      runBailianNative(
        'digital-human-lipsync',
        { model: 'wan2.2-s2v', image_url: 'https://x/f.png', audio_url: 'https://x/a.wav' },
        p.ctx,
        models,
      ),
    ).resolves.toMatchObject({ task_id: 'portrait-1', job_id: 'portrait-1' })
  })
  it('raw-request forwards an arbitrary path and method', async () => {
    const { ctx, calls } = fakeContext([{ data: [] }])
    await runBailianNative(
      'raw-request',
      { path: '/compatible-mode/v1/models', method: 'GET' },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/models')
    expect(calls()[0]?.method).toBe('GET')
    await expect(
      runBailianNative('raw-request', { path: 'models' }, ctx, models),
    ).rejects.toMatchObject({
      code: 'invalid_input',
    })
  })
  it('rejects an unknown operation', async () => {
    const { ctx } = fakeContext([])
    await expect(runBailianNative('nope', {}, ctx, models)).rejects.toBeInstanceOf(ProviderError)
  })
})

describe('editVideo（happyhorse-1.0-video-edit）', () => {
  const reply = { output: { task_id: 'edit-1', task_status: 'PENDING' }, request_id: 'req-edit-1' }
  const video = 'https://example.com/in.mp4'

  it('按官方形状发 input.media（1 个 video + reference_image）与 parameters', async () => {
    const { ctx, calls } = fakeContext([reply])
    const result = await editVideo(
      {
        model: 'happyhorse-1.0-video-edit',
        video,
        prompt: '把背景换成雪山',
        reference_images: ['https://example.com/r.png', 'data:image/png;base64,AAAA'],
        resolution: '720P',
        watermark: false,
        audio_setting: 'origin',
        seed: 7,
      },
      ctx,
      models,
    )
    expect(calls()[0]?.url).toContain('/api/v1/services/aigc/video-generation/video-synthesis')
    expect(calls()[0]?.headers).toMatchObject({ 'X-DashScope-Async': 'enable' })
    expect(calls()[0]?.body).toEqual({
      model: 'happyhorse-1.0-video-edit',
      input: {
        prompt: '把背景换成雪山',
        media: [
          { type: 'video', url: video },
          { type: 'reference_image', url: 'https://example.com/r.png' },
          { type: 'reference_image', url: 'data:image/png;base64,AAAA' },
        ],
      },
      parameters: { resolution: '720P', watermark: false, audio_setting: 'origin', seed: 7 },
    })
    expect(result).toEqual({ job_id: 'edit-1', task_id: 'edit-1', request_id: 'req-edit-1' })
  })
  it('分辨率默认取声明里的 1080P，且不带 ratio / duration / audio', async () => {
    const { ctx, calls } = fakeContext([reply])
    await editVideo({ model: 'happyhorse-1.0-video-edit', video, prompt: 'p' }, ctx, models)
    expect(calls()[0]?.body).toEqual({
      model: 'happyhorse-1.0-video-edit',
      input: { prompt: 'p', media: [{ type: 'video', url: video }] },
      parameters: { resolution: '1080P' },
    })
  })
  it('联网前拒绝：缺视频 / 本地路径 / 超 5 张参考图 / 非法取值 / 非编辑模型', async () => {
    const { ctx, calls } = fakeContext([])
    const bad = async (params: Record<string, unknown>) =>
      expect(
        editVideo(
          { model: 'happyhorse-1.0-video-edit', video, prompt: 'p', ...params },
          ctx,
          models,
        ),
      ).rejects.toMatchObject({ code: 'invalid_input' })
    await bad({ model: undefined })
    await bad({ video: '/tmp/in.mp4' })
    await bad({ video: 'data:video/mp4;base64,AAAA' })
    await bad({ prompt: ' ' })
    await bad({ reference_images: Array(6).fill('https://example.com/r.png') })
    await bad({ reference_images: ['/tmp/r.png'] })
    await bad({ resolution: '480P' })
    await bad({ audio_setting: 'mute' })
    await bad({ seed: -1 })
    await bad({ model: 'wan3.0-video' })
    expect(calls()).toHaveLength(0)
  })
  it('缺 task_id 时报 unknown，提醒不要重提', async () => {
    const { ctx } = fakeContext([{ output: {} }])
    await expect(
      editVideo({ model: 'happyhorse-1.0-video-edit', video, prompt: 'p' }, ctx, models),
    ).rejects.toMatchObject({ code: 'unknown' })
  })
  it('runBailianNative 分发 edit-video', async () => {
    const { ctx } = fakeContext([reply])
    await expect(
      runBailianNative(
        'edit-video',
        { model: 'happyhorse-1.0-video-edit', video, prompt: 'p' },
        ctx,
        models,
      ),
    ).resolves.toMatchObject({ task_id: 'edit-1' })
  })
})
