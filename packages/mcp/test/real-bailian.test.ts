/**
 * 百炼 MCP 工具经真实适配器（注入 fetch，不联网）：
 * 断言每个工具参数真的落到了上游请求体，重路由到 native 的工具走对了端点。
 */
import { recordedHandlers } from './handlers'
import { writeFileSync } from 'node:fs'
import { testDirectory } from '../../../test/temp'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'

/** 请求体按需逐层断言，用宽松的递归类型避免到处断言。 */
// oxlint-disable-next-line typescript/no-explicit-any -- 请求体逐层断言，不值得为每层写类型
type Body = Record<string, any>

const handlersWith = (reply: (url: string) => Response) =>
  recordedHandlers<Body>('bailian', { BAILIAN_API_KEY: 'k' }, reply)

/** 调用工具；上游回复不是重点，错误吞掉，只看发出的请求。 */
async function call(
  name: string,
  args: Record<string, unknown>,
  reply: (url: string) => Response = () => Response.json({ output: {} }),
) {
  const { handlers, captured } = handlersWith(reply)
  let error: unknown
  let result: Awaited<ReturnType<typeof handlers.callTool>> | undefined
  try {
    result = await handlers.callTool(name, args)
  } catch (cause) {
    error = cause
  }
  return { captured, error, result }
}

const chatSse = () =>
  new Response(
    'data: {"choices":[{"delta":{"content":"{}"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  )

const dir = testDirectory()
const wav = join(dir, 'a.wav')
writeFileSync(wav, Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]))
const png = join(dir, 'a.png')
writeFileSync(png, Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]))

describe('bailian chat', () => {
  it.each(['deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017'])(
    '%s 把 image_detail 仅写进每张图的 image_url',
    async (model) => {
      const { captured, error } = await call(
        'chat',
        {
          model: `bailian:${model}`,
          prompt: '比较图片',
          images: [png, png],
          image_detail: 'original',
          parameters: { top_p: 0.6 },
        },
        chatSse,
      )
      expect(error).toBeUndefined()
      const body = captured[0]!.body
      expect(body).not.toHaveProperty('image_detail')
      expect(body).not.toHaveProperty('detail')
      expect(body.top_p).toBe(0.6)
      const image = {
        type: 'image_url',
        image_url: { detail: 'original', url: expect.stringMatching(/^data:image/) },
      }
      expect(body.messages).toMatchObject([
        { role: 'user', content: [{ type: 'text' }, image, image] },
      ])
    },
  )

  it('省略精度时不为图片注入默认值', async () => {
    const { captured } = await call(
      'chat',
      { model: 'bailian:deepseek-v4.1-flash', prompt: '看图', images: [png] },
      chatSse,
    )
    expect(captured[0]!.body).not.toHaveProperty('messages.0.content.1.image_url.detail')
  })

  it.each([
    ['deepseek-v4.1-flash-1214', 'original', [png]],
    ['deepseek-v4.1-flash', 'invalid', [png]],
    ['deepseek-v4.1-flash', 'high', []],
  ] as const)('%s 拒绝未支持、无效或无图的精度设置 %s', async (model, detail, images) => {
    const { captured, error } = await call(
      'chat',
      { model: `bailian:${model}`, prompt: '看图', images, parameters: { image_detail: detail } },
      chatSse,
    )
    expect(String(error)).toContain('image_detail')
    expect(captured).toHaveLength(0)
  })

  it('thinking / thinking_budget / web_search / parameters 平铺进请求体顶层', async () => {
    const { captured, error } = await call(
      'chat',
      {
        model: 'bailian:qwen3.8-flash',
        prompt: 'hi',
        thinking: true,
        thinking_budget: 256,
        web_search: true,
        parameters: { top_p: 0.5 },
        max_tokens: 9,
        temperature: 0.2,
      },
      chatSse,
    )
    expect(error).toBeUndefined()
    const body = captured[0]!.body
    expect(body).toMatchObject({
      enable_thinking: true,
      thinking_budget: 256,
      enable_search: true,
      top_p: 0.5,
      max_tokens: 9,
      temperature: 0.2,
    })
  })

  it('json_mode 发 response_format=json_object', async () => {
    const { captured } = await call(
      'chat',
      { model: 'bailian:qwen3.8-flash', prompt: '给我 JSON', json_mode: true },
      chatSse,
    )
    expect(captured[0]!.body.response_format).toEqual({ type: 'json_object' })
  })
})

describe('bailian 重路由到 native', () => {
  it('embed：texts / dimensions 进兼容模式 embeddings', async () => {
    const { captured } = await call('embed', {
      model: 'bailian:text-embedding-v4',
      texts: ['猫'],
      dimensions: 512,
      parameters: { text_type: 'query' },
    })
    expect(captured[0]!.url).toContain('/compatible-mode/v1/embeddings')
    expect(captured[0]!.body).toMatchObject({
      model: 'text-embedding-v4',
      input: ['猫'],
      dimensions: 512,
      text_type: 'query',
    })
  })

  it('embed：contents 走多模态向量化', async () => {
    const { captured } = await call('embed', {
      model: 'qwen3-vl-embedding',
      contents: [{ text: '猫' }],
      dimensions: 256,
    })
    expect(captured[0]!.url).toContain('multimodal-embedding')
    expect(captured[0]!.body).toMatchObject({
      model: 'qwen3-vl-embedding',
      input: { contents: [{ text: '猫' }] },
      parameters: { dimension: 256 },
    })
  })

  it('rerank：query / documents / top_n / return_documents，模型去渠道前缀', async () => {
    const { captured } = await call('rerank', {
      model: 'bailian:qwen3.7-text-rerank',
      query: 'q',
      documents: ['a', 'b'],
      top_n: 1,
      return_documents: true,
    })
    expect(captured[0]!.url).toContain('text-rerank')
    expect(captured[0]!.body).toEqual({
      model: 'qwen3.7-text-rerank',
      input: { query: 'q', documents: ['a', 'b'] },
      parameters: { return_documents: true, top_n: 1 },
    })
  })

  it('speech_to_text：URL 原样，context / language / itn / parameters 生效', async () => {
    const { captured } = await call('speech_to_text', {
      audio: 'https://example.com/a.wav',
      model: 'bailian:qwen3-asr-flash',
      context: '术语',
      language: 'zh',
      itn: true,
      parameters: { seed: 1 },
    })
    expect(captured[0]!.url).toContain('/compatible-mode/v1/chat/completions')
    expect(captured[0]!.body).toMatchObject({
      model: 'qwen3-asr-flash',
      seed: 1,
      asr_options: { language: 'zh', enable_itn: true },
    })
    expect(captured[0]!.body.messages[0]).toEqual({
      role: 'system',
      content: [{ type: 'text', text: '术语' }],
    })
    expect(captured[0]!.body.messages[1].content[0].input_audio.data).toBe(
      'https://example.com/a.wav',
    )
  })

  it('speech_to_text：默认模型走原生接口，本地文件读成 Data URI', async () => {
    const { captured, error } = await call('speech_to_text', { audio: wav })
    expect(error).toBeUndefined()
    expect(captured[0]!.body.model).toBe('qwen-audio-3.1-asr-flash')
    expect(captured[0]!.body.input.messages[0].content[0].input_audio.data).toMatch(
      /^data:audio\/wav;base64,/,
    )
    expect(captured[0]!.body.parameters.format).toBe('wav')
  })

  it('clone_voice：audio / url 别名、target_model、prefix、language、降噪与时长', async () => {
    const { captured } = await call('clone_voice', {
      audio: 'https://example.com/a.wav',
      target_model: 'bailian:cosyvoice-v3.5-flash',
      prefix: 'abc',
      language: 'zh',
      enable_preprocess: true,
      max_prompt_audio_length: 12,
    })
    expect(captured[0]!.url).toContain('/audio/tts/customization')
    const body = captured[0]!.body
    expect(body.input).toMatchObject({
      action: 'create_voice',
      target_model: 'cosyvoice-v3.5-flash',
      prefix: 'abc',
      audio: 'https://example.com/a.wav',
    })
    expect(JSON.stringify(body)).toContain('language_hints')
    expect(JSON.stringify(body)).toContain('enable_preprocess')
  })

  it('clone_voice：旧 url 并入 audio', async () => {
    const { captured } = await call('clone_voice', {
      url: 'https://example.com/a.wav',
      target_model: 'cosyvoice-v3.5-flash',
    })
    expect(captured[0]!.body.input.audio).toBe('https://example.com/a.wav')
  })

  it('design_voice：描述、试听文本与格式进 customization', async () => {
    const { captured } = await call('design_voice', {
      voice_prompt: '沉稳的中年男性',
      preview_text: '这是一段用于试听的文本，长度足够。',
      target_model: 'bailian:cosyvoice-v3.5-flash',
      prefix: 'abc',
      language: 'zh',
      sample_rate: 24000,
      response_format: 'wav',
    })
    expect(captured[0]!.url).toContain('/audio/tts/customization')
    expect(JSON.stringify(captured[0]!.body)).toContain('沉稳的中年男性')
    expect(JSON.stringify(captured[0]!.body)).toContain('"sample_rate":24000')
  })

  it('animate_portrait：image / audio 换成 image_url / audio_url，resolution 与 parameters 生效', async () => {
    const { captured } = await call('animate_portrait', {
      model: 'bailian:wan2.2-s2v',
      image: 'https://example.com/a.png',
      audio: 'https://example.com/a.wav',
      resolution: '480P',
      parameters: { style: 'speech' },
    })
    expect(captured[0]!.url).toContain('/video-synthesis')
    expect(captured[0]!.body).toMatchObject({
      model: 'wan2.2-s2v',
      input: { image_url: 'https://example.com/a.png', audio_url: 'https://example.com/a.wav' },
      parameters: { resolution: '480P', style: 'speech' },
    })
  })

  it('edit_video：video / reference_images 进 input.media，音频、水印、种子、分辨率生效', async () => {
    const { captured } = await call('edit_video', {
      model: 'bailian:happyhorse-1.0-video-edit',
      video: 'https://example.com/in.mp4',
      prompt: '换成水彩风格',
      reference_images: ['https://example.com/r.png'],
      resolution: '720P',
      watermark: false,
      audio_setting: 'origin',
      seed: 3,
      parameters: { extra_flag: 1 },
    })
    expect(captured[0]!.url).toContain('/api/v1/services/aigc/video-generation/video-synthesis')
    expect(captured[0]!.body).toEqual({
      model: 'happyhorse-1.0-video-edit',
      input: {
        prompt: '换成水彩风格',
        media: [
          { type: 'video', url: 'https://example.com/in.mp4' },
          { type: 'reference_image', url: 'https://example.com/r.png' },
        ],
      },
      parameters: {
        extra_flag: 1,
        resolution: '720P',
        watermark: false,
        audio_setting: 'origin',
        seed: 3,
      },
    })
  })
})

describe('bailian 图片 / 视频 / 语音经 submit', () => {
  it('generate_image：负向提示词、扩写、水印、尺寸、张数、种子、thinking、parameters', async () => {
    const { captured } = await call('generate_image', {
      model: 'bailian:qwen-image-3.0',
      prompt: 'p',
      images: [png],
      negative_prompt: 'bad',
      prompt_extend: true,
      watermark: true,
      size: '1024*1024',
      n: 2,
      seed: 7,
      thinking: true,
      parameters: { prompt_extend_mode: 'direct' },
    })
    const body = captured[0]!.body
    expect(body.parameters).toMatchObject({
      negative_prompt: 'bad',
      prompt_extend: true,
      watermark: true,
      size: '1024*1024',
      n: 2,
      seed: 7,
      enable_thinking: true,
      prompt_extend_mode: 'direct',
    })
    expect(body.input.messages[0].content[1].image).toMatch(/^data:image\/png;base64,/)
  })

  it('generate_video：画幅、时长、种子、分辨率、扩写、音频、水印与首帧', async () => {
    const { captured, error } = await call(
      'generate_video',
      {
        model: 'bailian:wan3.0-video',
        prompt: 'p',
        resolution: '1080P',
        ratio: '9:16',
        duration: 6,
        seed: 3,
        prompt_extend: true,
        audio: false,
        watermark: true,
        parameters: { custom: 1 },
      },
      () => Response.json({ output: { task_id: 't1', task_status: 'PENDING' } }),
    )
    expect(error).toBeUndefined()
    expect(captured[0]!.body.parameters).toMatchObject({
      resolution: '1080P',
      ratio: '9:16',
      duration: 6,
      seed: 3,
      prompt_extend: true,
      audio: false,
      watermark: true,
      custom: 1,
    })
  })

  it('text_to_speech：voice / instructions 生效', async () => {
    const { captured } = await call('text_to_speech', {
      text: '你好',
      voice: 'Cherry',
      instructions: '温柔',
    })
    expect(captured[0]!.body.input).toMatchObject({
      text: '你好',
      voice: 'Cherry',
      instruction: '温柔',
    })
  })

  it('text_to_speech：out_dir 把音频下载到目录', async () => {
    const out = join(dir, 'tts-out')
    const { result, error } = await call(
      'text_to_speech',
      { text: '你好', voice: 'Cherry', out_dir: out },
      (url) =>
        url.includes('/synthesis') || url.includes('SpeechSynthesizer')
          ? Response.json({ output: { audio: { url: 'https://example.com/a.wav' } } })
          : new Response(Uint8Array.from([1, 2, 3])),
    )
    expect(error).toBeUndefined()
    expect((result!.content[0] as { text: string }).text).toContain(out)
  })

  it('text_to_speech 的模型清单里列出了 MiniMax 语音模型', async () => {
    const { handlers } = handlersWith(() => Response.json({ output: {} }))
    const tools = await handlers.listTools()
    const tts = tools.find((item) => item.name === 'text_to_speech')
    const description = String(
      (tts?.inputSchema.properties?.model as { description?: string } | undefined)?.description ??
        '',
    )
    expect(description).toContain('MiniMax/speech-2.8-hd')
    expect(description).toContain('MiniMax/speech-02-turbo')
    expect(tts?.description ?? '').toContain('aliyun/minimax-speech-2.8-hd')
  })

  it('text_to_speech：平铺的模型专属参数写进请求', async () => {
    const qwen = await call('text_to_speech', {
      text: '你好',
      model: 'bailian:qwen-audio-4-tts',
      voice: 'longanhuan_v4',
      duration: 2,
    })
    expect(qwen.captured[0]!.body.input).toMatchObject({ voice: 'longanhuan_v4', duration: 2 })
    const minimax = await call('text_to_speech', {
      text: '你好',
      model: 'bailian:MiniMax/speech-2.8-hd',
      voice: 'male-qn-qingse',
      emotion: 'happy',
    })
    expect(minimax.captured[0]!.body.input).toMatchObject({
      voice_setting: { voice_id: 'male-qn-qingse', emotion: 'happy' },
    })
  })

  it('text_to_speech：MiniMax 语音模型用 voice_setting，hex 音频回成 audio 块', async () => {
    const { captured, result, error } = await call(
      'text_to_speech',
      {
        text: '你好',
        model: 'bailian:MiniMax/speech-2.8-hd',
        voice: 'male-qn-qingse',
        parameters: { emotion: 'happy', speed: 1.2 },
      },
      () =>
        Response.json({
          output: {
            data: { audio: '494433' },
            extra_info: { audio_format: 'mp3', audio_length: 1200, usage_characters: 2 },
          },
          usage: { characters: 2 },
        }),
    )
    expect(error).toBeUndefined()
    expect(captured[0]!.body.input).toMatchObject({
      text: '你好',
      voice_setting: { voice_id: 'male-qn-qingse', emotion: 'happy', speed: 1.2 },
    })
    const audio = result!.content.find((item) => item.type === 'audio')
    expect(audio).toMatchObject({ type: 'audio', mimeType: 'audio/mpeg' })
  })
})

describe('bailian 转售模型', () => {
  const task = () => Response.json({ output: { task_id: 't-1', task_status: 'PENDING' } })

  it('generate_image：parameters 里的画幅和组图参数进请求体，返回可查询的任务', async () => {
    const { captured, error, result } = await call(
      'generate_image',
      {
        model: 'bailian:kling/kling-v4-image-generation',
        prompt: '猫',
        images: ['https://x.test/a.png'],
        parameters: { aspect_ratio: '3:4', result_type: 'series', series_amount: 3 },
      },
      task,
    )
    expect(error).toBeUndefined()
    expect(JSON.stringify(result)).toContain('t-1')
    expect(captured).toHaveLength(1)
    expect(captured[0]!.body).toEqual({
      model: 'kling/kling-v4-image-generation',
      input: {
        messages: [{ role: 'user', content: [{ text: '猫' }, { image: 'https://x.test/a.png' }] }],
      },
      parameters: {
        watermark: false,
        resolution: '2k',
        aspect_ratio: '3:4',
        result_type: 'series',
        series_amount: 3,
      },
    })
  })

  it('工具 schema 平铺列出的模型专属参数都会生效', async () => {
    const long = await call(
      'generate_image',
      {
        model: 'bailian:kling/kling-v4-long-image-generation',
        prompt: '官网首页',
        skill: 'webpage',
      },
      task,
    )
    expect(long.error).toBeUndefined()
    expect(long.captured[0]!.body.parameters).toMatchObject({ skill: 'webpage' })
    const wan = await call('generate_image', {
      model: 'bailian:wan2.7-image-pro',
      prompt: '猫',
      enable_sequential: true,
    })
    expect(wan.captured[0]!.body.parameters).toMatchObject({ enable_sequential: true })
    const video = await call(
      'generate_video',
      {
        model: 'bailian:kling/kling-v4-omni-reference-video-generation',
        prompt: '猫',
        reference_images: ['https://x.test/a.png'],
        element_list: [{ element_id: 7 }],
      },
      task,
    )
    expect(video.captured[0]!.body.input).toMatchObject({ element_list: [{ element_id: 7 }] })
  })

  it('所选模型没有声明的专属参数直接报错，不静默丢掉', async () => {
    const { handlers, captured } = handlersWith(task)
    const args = {
      model: 'bailian:kling/kling-v4-video-generation',
      prompt: '海上日落',
      resolution: '4K',
    }
    await expect(
      handlers.callTool('generate_video', { ...args, dynamic_range: 'hdr' }),
    ).rejects.toThrow(/dynamic_range.*happywan-prime/)
    expect(captured).toHaveLength(0)
    // 关闭状态和空值等于没有要求
    await handlers.callTool('generate_video', {
      ...args,
      return_last_frame: false,
      dynamic_range: null,
    })
    expect(captured).toHaveLength(1)
  })

  it('generate_video：样片 ID 可单独转正片；generate_music 省略模型时用百炼默认', async () => {
    const final = await call(
      'generate_video',
      { model: 'bailian:kling/kling-v4.5-preview-video-generation', draft_id: 'draft-1' },
      task,
    )
    expect(final.error).toBeUndefined()
    expect(final.captured[0]!.body.input).toEqual({ draft_id: 'draft-1' })
    const music = await call('generate_music', { prompt: '钢琴小品' }, task)
    expect(String(music.error)).toContain('业务空间专属域名')
  })

  it('generate_video：编辑任务和官方主体从 parameters 传入', async () => {
    const { captured, error } = await call(
      'generate_video',
      {
        model: 'bailian:kling/kling-v4-omni-reference-video-generation',
        prompt: '换成夜景',
        reference_videos: ['https://x.test/a.mp4'],
        parameters: { reference_task_type: 'edit', element_list: [{ element_id: 7 }] },
      },
      task,
    )
    expect(error).toBeUndefined()
    expect(captured[0]!.body).toMatchObject({
      input: {
        media: [{ type: 'base', url: 'https://x.test/a.mp4' }],
        element_list: [{ element_id: 7 }],
      },
      parameters: { mode: 'pro' },
    })
    expect(captured[0]!.body.parameters).not.toHaveProperty('element_list')
    expect(captured[0]!.body.parameters).not.toHaveProperty('reference_task_type')
  })
})
