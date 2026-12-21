import { describe, it, expect } from 'vite-plus/test'
import {
  bailianAdapter,
  createBailianPlanAdapter,
  createQwenPlanAdapter,
  models,
} from '../src/index'
import { fakeContext, sse } from './helpers'

const secrets = {
  BAILIAN_API_KEY: 'metered',
  DASHSCOPE_API_KEY: 'another',
  BAILIAN_TOKEN_PLAN_API_KEY: 'bailian-sub',
  QWEN_TOKEN_PLAN_API_KEY: 'qwen-sub',
  BAILIAN_BASE_URL: 'https://wrong.example',
  DASHSCOPE_BASE_URL: 'https://also-wrong.example',
}
const message = { role: 'user' as const, content: '你好' }
const answer = () =>
  sse('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
const question = { type: 'choice', instructions: '选一项', criteria: { ok: '通过', no: '拒绝' } }
const decision = {
  model: 'decision-model',
  state: { comment: '测试' },
  questions: { id: question },
}
const video = { kind: 'video' as const, assetId: 'https://example.com/video.mp4' }
const image = { kind: 'image' as const, assetId: 'https://example.com/photo.png' }
const audio = { kind: 'audio' as const, assetId: 'https://example.com/voice.wav' }
const products = [
  {
    channel: 'bailian-plan',
    key: 'bailian-sub',
    base: 'https://token-plan.cn-beijing.maas.aliyuncs.com',
    adapter: createBailianPlanAdapter(models),
  },
  {
    channel: 'qwen-plan',
    key: 'qwen-sub',
    base: 'https://token-plan.maas.qianwenaiapi.com',
    adapter: createQwenPlanAdapter(models),
  },
]

describe.each(products)('$channel 端到端请求协议', ({ channel, key, base, adapter }) => {
  it('套餐鉴权与路由独立，保留大小写和快照 ID', async () => {
    for (const id of [
      'MiniMax-M2.5',
      'deepseek-v4-pro-0813',
      'deepseek-v4-flash-0731',
      'qwen3.6-plus',
      'auto',
    ]) {
      const { ctx, calls } = fakeContext([answer()], {
        secrets,
        settings: { workspaceId: 'workspace', region: 'us-east-1' },
      })
      await adapter.submit(
        {
          capability: 'text.chat',
          model: `${channel}:${id}`,
          input: { messages: [message], extra: { model: 'other' } },
        },
        ctx,
      )
      expect(calls()).toMatchObject([
        {
          url: base + '/compatible-mode/v1/chat/completions',
          headers: { Authorization: 'Bearer ' + key },
          body: { model: id },
        },
      ])
    }
  })

  it('视频提交超时保留未知状态，只用一次本套餐密钥', async () => {
    const { ctx, calls } = fakeContext(
      [Response.json({ code: 'Timeout', message: 'timeout' }, { status: 504 })],
      { secrets },
    )
    await expect(
      adapter.submit(
        {
          capability: 'video.generate',
          model: 'wan3.0-video',
          input: { prompt: 'sea' },
        },
        ctx,
      ),
    ).rejects.toMatchObject({ outcome: 'unknown', retryable: false })
    expect(calls()).toMatchObject([
      {
        url: base + '/api/v1/services/aigc/video-generation/video-synthesis',
        headers: { Authorization: 'Bearer ' + key, 'X-DashScope-Async': 'enable' },
      },
    ])
  })

  it('未声明图片精度的套餐在读取素材或提交前拒绝 image_detail', async () => {
    const { ctx, calls } = fakeContext([], { secrets })
    await expect(
      adapter.submit(
        {
          capability: 'text.chat',
          model: `${channel}:deepseek-v4.1-flash-1017`,
          input: {
            messages: [{ role: 'user', content: [{ type: 'image', image }] }],
            extra: { image_detail: 'original' },
          },
        },
        ctx,
      ),
    ).rejects.toThrow('image_detail')
    expect(calls()).toHaveLength(0)
  })

  it('套餐图片可直接用公网参考图，张数、总像素和参考数量在提交前校验', async () => {
    const result = {
      output: {
        choices: [{ message: { content: [{ image: 'https://example.com/result.png' }] } }],
      },
    }
    const { ctx, body, calls } = fakeContext([result], { secrets })
    const model = 'qwen-image-2.0-pro'
    const input = { prompt: '将背景换成远山', references: [image], width: 1024, height: 1024 }
    await expect(
      adapter.submit({ capability: 'image.generate', model, input }, ctx),
    ).resolves.toMatchObject({ state: 'succeeded', outputs: [{ kind: 'image' }] })
    expect(calls()[0]).toMatchObject({
      url: base + '/api/v1/services/aigc/multimodal-generation/generation',
      headers: { Authorization: 'Bearer ' + key },
    })
    expect(body()).toMatchObject({
      model,
      input: { messages: [{ content: [{ text: input.prompt }, { image: image.assetId }] }] },
      parameters: { size: '1024*1024' },
    })
    for (const patch of [
      { count: 7 },
      { width: 100, height: 100 },
      { references: [image, image, image, image] },
    ]) {
      await expect(
        adapter.submit({ capability: 'image.generate', model, input: { ...input, ...patch } }, ctx),
      ).rejects.toMatchObject({ code: 'invalid_input' })
    }
    expect(calls()).toHaveLength(1)
  })

  it('参考素材保持顺序，查询、取消均沿用套餐凭证', async () => {
    const { ctx, body, calls } = fakeContext(
      [
        { output: { task_id: 'job/1' } },
        { output: { task_status: 'RUNNING' } },
        {
          output: {
            task_status: 'SUCCEEDED',
            video_url: 'https://example.com/a.mov',
            output_format: 'mov',
            last_frame_url: 'https://example.com/z.jpg',
          },
          usage: { duration: 8 },
        },
        { output: { task_status: 'CANCELED' } },
      ],
      { secrets },
    )
    const input = {
      prompt: '剪辑视频1',
      references: [video, audio, image],
      duration: -1,
      extra: { reference_task_type: 'edit', output_format: 'mov', return_last_frame: true },
    }
    const task = await adapter.submit(
      { capability: 'video.generate', model: 'happywan', input },
      ctx,
    )
    expect(task).toMatchObject({ state: 'pending', remoteId: 'job/1' })
    expect(body()).toEqual({
      model: 'happywan',
      input: {
        prompt: input.prompt,
        media: [
          { type: 'reference_video', url: video.assetId },
          { type: 'reference_audio', url: audio.assetId },
          { type: 'reference_image', url: image.assetId },
        ],
      },
      parameters: {
        ...input.extra,
        resolution: '1080P',
        duration: -1,
        audio: true,
        watermark: false,
      },
    })
    expect(calls()[0]?.headers).not.toHaveProperty('X-DashScope-OssResourceResolve')
    await expect(adapter.poll!('job/1', ctx)).resolves.toMatchObject({ state: 'pending' })
    await expect(adapter.poll!('job/1', ctx)).resolves.toMatchObject({
      state: 'succeeded',
      outputs: [
        { kind: 'video', mime: 'video/quicktime' },
        { kind: 'image', mime: 'image/jpeg' },
      ],
      usage: { seconds: 8 },
    })
    await adapter.cancel!('job/1', ctx)
    const taskPath = base + '/api/v1/tasks/job%2F1'
    expect(calls().map(({ url }) => url)).toEqual([
      base + '/api/v1/services/aigc/video-generation/video-synthesis',
      taskPath,
      taskPath,
      taskPath + '/cancel',
    ])
    for (const call of calls()) expect(call.headers?.Authorization).toBe('Bearer ' + key)
  })

  it('支持尾帧单独生成、临时地址延长、用套餐合成和识别语音', async () => {
    const { ctx, body, calls } = fakeContext(
      [
        { output: { task_id: 'job1' } },
        { output: { task_id: 'job2' } },
        { output: { audio: { url: 'https://example.com/a.wav' } } },
        {
          output: { text: '你好', sentence: { begin_time: 100, end_time: 600, text: '你好' } },
          usage: { duration: 1 },
        },
        { output: { text: '文字' } },
      ],
      { secrets },
    )
    await adapter.submit(
      {
        capability: 'video.generate',
        model: 'happywan',
        input: { prompt: '', lastFrame: { kind: 'image', assetId: 'frame.png' } },
      },
      ctx,
    )
    expect(body().input).toEqual({
      media: [{ type: 'last_frame', url: 'data:image/png;base64,AQID' }],
    })
    await adapter.submit(
      {
        capability: 'video.generate',
        model: 'happywan',
        input: {
          prompt: '延长',
          references: [{ kind: 'video', assetId: 'oss://a/b.mp4' }],
          duration: 45,
          extra: { reference_task_type: 'extend' },
        },
      },
      ctx,
    )
    expect(calls()[1]?.headers).toHaveProperty('X-DashScope-OssResourceResolve', 'enable')
    expect(body(1).parameters).toMatchObject({ duration: 45, reference_task_type: 'extend' })
    const tts = 'qwen-audio-3.0-tts-plus'
    await adapter.submit(
      { capability: 'audio.speech', model: tts, input: { text: '你好', voice: 'longanhuan_v3.6' } },
      ctx,
    )
    expect(calls()[2]?.url).toBe(base + '/api/v1/services/audio/tts/SpeechSynthesizer')
    expect(body(2)).toMatchObject({ model: tts, input: { voice: 'longanhuan_v3.6', text: '你好' } })
    const asr = 'qwen-audio-3.0-asr-flash'
    const result = await adapter.submit(
      { capability: 'audio.transcribe', model: asr, input: { audio, language: 'zh' } },
      ctx,
    )
    expect(body(3)).toMatchObject({
      model: asr,
      input: {
        messages: [{ content: [{ type: 'input_audio', input_audio: { data: audio.assetId } }] }],
      },
      parameters: { format: 'wav', language_hints: ['zh'] },
    })
    expect(result).toMatchObject({
      state: 'succeeded',
      outputs: [
        { type: 'text', text: '你好' },
        { type: 'json', value: { segments: [{ start: 0.1, end: 0.6, text: '你好' }] } },
      ],
      usage: { seconds: 1 },
    })
    expect(
      await adapter.native!('asr', { audio: 'data:audio/mpeg;base64,AA==' }, ctx),
    ).toMatchObject({ text: '文字' })
    expect(body(4)).toMatchObject({ model: asr, parameters: { format: 'mp3' } })
    for (const call of calls()) expect(call.headers?.Authorization).toBe('Bearer ' + key)
  })

  it('系统决策使用独立端点，保留原始答案和用量，错误不重发', async () => {
    const response = {
      answers: { id: { choice: 'ok', confidence: 0.9 } },
      usage: { input_tokens: 42 },
    }
    const { ctx, calls } = fakeContext(
      [response, Response.json({ message: 'unavailable' }, { status: 503 })],
      {
        secrets,
      },
    )
    expect(await adapter.native!('decision', decision, ctx)).toEqual(response)
    expect(calls()[0]).toMatchObject({
      url: base + '/compatible-mode/v1/systemone',
      headers: { Authorization: 'Bearer ' + key },
      body: decision,
    })
    await expect(adapter.native!('decision', decision, ctx)).rejects.toMatchObject({
      retryable: false,
    })
    expect(calls()).toHaveLength(2)
  })
})

describe('套餐边界', () => {
  const plan = products[1]!.adapter
  it('未知模型、渠道混用、缺密钥、套餐外操作和自动路由不支持的参数均不联网', async () => {
    const { ctx, fetch } = fakeContext([], {
      secrets: { ...secrets, QWEN_TOKEN_PLAN_API_KEY: ' ' },
    })
    const chat = {
      capability: 'text.chat' as const,
      model: 'qwen4-max',
      input: { messages: [message] },
    }
    await expect(plan.submit(chat, ctx)).rejects.toMatchObject({ code: 'auth' })
    await expect(plan.poll!('task', ctx)).rejects.toMatchObject({ code: 'auth' })
    await expect(plan.native!('decision', decision, ctx)).rejects.toMatchObject({ code: 'auth' })
    for (const model of [
      'qwen-plan:qwen4-max',
      'bailian-plan:qwen4-max',
      'happywan',
      'qwen3.7-max',
    ]) {
      await expect(
        bailianAdapter.submit({ ...chat, model, remoteOnly: true }, ctx),
      ).rejects.toMatchObject({ code: 'invalid_input' })
    }
    for (const model of [
      'bailian-plan:qwen4-max',
      'unknown',
      'qwen4-max-preview',
      'qwen-image-3.0',
      'qwen-audio-3.0-realtime-plus',
      'decision-model',
    ]) {
      await expect(plan.submit({ ...chat, model, remoteOnly: true }, ctx)).rejects.toMatchObject({
        code: 'invalid_input',
      })
    }
    await expect(plan.native!('raw-request', { path: '/foo' }, ctx)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetch).not.toHaveBeenCalled()
    const keyed = fakeContext([answer()], { secrets })
    for (const input of [
      { toolChoice: 'none' as const },
      { extra: { thinking_budget: 4 } },
      { extra: { thinking: { budget_tokens: 5 } } },
    ]) {
      await expect(
        plan.submit({ ...chat, model: 'auto', input: { ...chat.input, ...input } }, keyed.ctx),
      ).rejects.toMatchObject({ code: 'invalid_input' })
    }
    await plan.submit(
      {
        ...chat,
        model: 'auto',
        input: {
          ...chat.input,
          tools: [
            { name: 'local', description: '测试', parameters: { type: 'object', properties: {} } },
          ],
        },
      },
      keyed.ctx,
    )
    expect(keyed.calls()).toHaveLength(1)
    expect(keyed.body().tools).toHaveLength(1)
    expect(keyed.body()).not.toHaveProperty('tool_choice')
  })

  it('不合规的任务模式、时长、素材数量和决策输入在上传前拦截', async () => {
    const { ctx, fetch } = fakeContext([], { secrets, mime: 'audio/wav', files: { duration: 301 } })
    for (const input of [
      { lastFrame: image, references: [video] },
      { lastFrame: image, extra: { reference_task_type: 'reference' } },
      { references: [image, video], extra: { reference_task_type: 'extend' } },
      { references: [image], extra: { reference_task_type: 'edit' } },
      { references: [video], duration: 4, extra: { reference_task_type: 'edit' } },
      { references: [video], aspectRatio: '16:9', extra: { reference_task_type: 'extend' } },
      { references: [audio], extra: { reference_task_type: 'unknown' } },
      { parameters: { output_format: 'not-a-video' } },
      { parameters: { return_last_frame: 'false' } },
      { duration: 46 },
      { duration: 1 },
      { duration: 3.5 },
      { seed: 123 },
      { references: Array(11).fill(video) },
      { references: Array(11).fill(audio) },
      { references: Array(51).fill(image) },
    ]) {
      await expect(
        plan.submit(
          { capability: 'video.generate', model: 'happywan', input: { prompt: '生成', ...input } },
          ctx,
        ),
      ).rejects.toMatchObject({ code: 'invalid_input' })
    }
    const frame = { url: image.assetId }
    for (const patch of [
      { state: null },
      { state: 42 },
      { questions: {} },
      { questions: { a: { type: 'bad', instructions: 'test' } } },
      { questions: { a: { ...question, images: Array(5).fill(frame) } } },
      { images: Array(17).fill(frame) },
      { image: { url: 'file:///test' } },
      { image: frame, images: [frame] },
    ]) {
      await expect(plan.native!('decision', { ...decision, ...patch }, ctx)).rejects.toMatchObject({
        code: 'invalid_input',
      })
    }
    await expect(
      plan.native!(
        'asr',
        { audio: audio.assetId, parameters: { language_hints: ['en', 'zh', 'fr', 'de', 'ja'] } },
        ctx,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      plan.native!('asr', { audio: { kind: 'audio', assetId: 'clip.wav' } }, ctx),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetch).not.toHaveBeenCalled()
  })
})
