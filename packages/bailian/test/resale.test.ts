import { describe, expect, it } from 'vite-plus/test'
import { bailianAdapter } from '../src/index'
import { fakeContext } from './helpers'

const task = { output: { task_id: 't-1', task_status: 'PENDING' } }
const img = (assetId = 'https://x.test/a.png') => ({ kind: 'image' as const, assetId })
const vid = (assetId = 'https://x.test/a.mp4') => ({ kind: 'video' as const, assetId })
const aud = (assetId = 'https://x.test/a.mp3') => ({ kind: 'audio' as const, assetId })

/** 只列断言要读的字段。 */
interface Body {
  url: string
  model: string
  input: {
    prompt?: string
    media: Array<{ type: string; url: string }>
    messages: Array<{ content: unknown[] }>
  }
  parameters: Record<string, unknown>
}

async function send(
  capability: 'video.generate' | 'image.generate',
  model: string,
  input: Record<string, unknown>,
) {
  const { ctx, body, calls } = fakeContext([task])
  await expect(
    bailianAdapter.submit({ capability, model, input: { prompt: '猫', ...input } } as never, ctx),
  ).resolves.toMatchObject({ state: 'pending', remoteId: 't-1' })
  expect(calls()).toHaveLength(1)
  expect(calls()[0]!.headers).toMatchObject({ 'X-DashScope-Async': 'enable' })
  return { ...(body() as Body), url: calls()[0]!.url }
}
const video = (model: string, input: Record<string, unknown> = {}) =>
  send('video.generate', model, input)
const image = (model: string, input: Record<string, unknown> = {}) =>
  send('image.generate', model, input)

async function rejects(capability: string, model: string, input: Record<string, unknown>) {
  const { ctx, fetch } = fakeContext([])
  await expect(
    bailianAdapter.submit({ capability, model, input: { prompt: '猫', ...input } } as never, ctx),
  ).rejects.toMatchObject({ code: 'invalid_input' })
  expect(fetch).not.toHaveBeenCalled()
}

describe('转售视频模型', () => {
  it('可灵：分辨率换成 mode，画幅只在没有帧图时发送', async () => {
    const text = await video('kling/kling-v4-video-generation', {
      aspectRatio: '9:16',
      duration: 3,
    })
    expect(text.url).toContain('/video-generation/video-synthesis')
    expect(text.input).toEqual({ prompt: '猫' })
    expect(text.parameters).toEqual({
      watermark: false,
      mode: 'pro',
      aspect_ratio: '9:16',
      duration: 3,
    })
    const frames = await video('kling/kling-v4-video-generation', {
      prompt: '',
      lastFrame: img(),
      aspectRatio: '1:1',
      resolution: '4K',
    })
    expect(frames.input).toEqual({ media: [{ type: 'last_frame', url: 'https://x.test/a.png' }] })
    expect(frames.parameters).toEqual({ watermark: false, mode: '4k' })
  })

  it('可灵全能参考：编辑任务把第一段视频作为 base，官方主体放在 input', async () => {
    const references = [vid(), vid('https://x.test/b.mp4'), img()]
    const extra = { reference_task_type: 'edit', element_list: [{ element_id: 1 }] }
    const out = await video('kling/kling-v4-omni-reference-video-generation', {
      prompt: '把 @video1 里的人换成 @image1',
      references,
      extra,
    })
    expect(out.input).toEqual({
      prompt: '把 <<<video_1>>> 里的人换成 <<<image_1>>>',
      media: [
        { type: 'base', url: 'https://x.test/a.mp4' },
        { type: 'feature', url: 'https://x.test/b.mp4' },
        { type: 'refer', url: 'https://x.test/a.png' },
      ],
      element_list: [{ element_id: 1 }],
    })
    expect(out.parameters).toEqual({ watermark: false, mode: 'pro' })
  })

  it('可灵 4.0 Flash：只有 720P，全能参考可以保留原声', async () => {
    const text = await video('kling/kling-v4-flash-video-generation', { duration: 20 })
    expect(text.parameters).toEqual({ watermark: false, mode: 'std', duration: 20 })
    const out = await video('kling/kling-v4-flash-omni-reference-video-generation', {
      references: [vid()],
      extra: { reference_task_type: 'edit', keep_original_sound: true },
    })
    expect(out.input.media).toEqual([{ type: 'base', url: 'https://x.test/a.mp4' }])
    expect(out.parameters).toEqual({ watermark: false, mode: 'std', keep_original_sound: true })
  })

  it('可灵 4.5 Preview：发 resolution 不发 mode，样片 ID 单独转正片', async () => {
    const model = 'kling/kling-v4.5-preview-video-generation'
    const draft = await video(model, { resolution: '480P', aspectRatio: '4:3', duration: 45 })
    expect(draft.parameters).toEqual({
      watermark: false,
      resolution: '480p',
      aspect_ratio: '4:3',
      duration: 45,
    })
    const final = await video(model, { prompt: '', extra: { draft_id: 'draft-1' } })
    expect(final.input).toEqual({ draft_id: 'draft-1' })
    expect(final.parameters).toEqual({ watermark: false, resolution: '1080p' })
  })

  it('样片结果带 draft_id', async () => {
    const { ctx } = fakeContext([
      {
        output: { task_status: 'SUCCEEDED', video_url: 'https://x.test/1.mp4', id: 'draft-1' },
        usage: { duration: 5 },
      },
    ])
    await expect(bailianAdapter.poll!('t-1', ctx)).resolves.toMatchObject({
      outputs: [{ kind: 'video' }, { type: 'json', value: { draft_id: 'draft-1' } }],
    })
  })

  it('PixVerse：按型号发 resolution 或 size，参考素材带名称', async () => {
    const v7 = await video('pixverse/pixverse-v7-r2v', {
      prompt: '@image1 跟着@audio1唱',
      references: [img(), aud()],
      aspectRatio: '9:16',
      audio: false,
    })
    expect(v7.input).toEqual({
      prompt: '@image1 跟着@audio1 唱',
      media: [
        { type: 'image_url', url: 'https://x.test/a.png', ref_name: 'image1' },
        { type: 'audio_url', url: 'https://x.test/a.mp3', ref_name: 'audio1' },
      ],
    })
    expect(v7.parameters).toMatchObject({
      resolution: '720P',
      aspect_ratio: '9:16',
      duration: 5,
      audio: false,
    })
    const follow = await video('pixverse/pixverse-v7-r2v', {
      references: [vid()],
      aspectRatio: 'auto',
      duration: -1,
    })
    expect(follow.parameters).toMatchObject({ aspect_ratio: 'auto', duration: 'auto' })
    const c1 = await video('pixverse/pixverse-c1-t2v', { resolution: '1080P', aspectRatio: '4:3' })
    expect(c1.parameters).toMatchObject({ size: '1664*1248' })
    expect(c1.parameters).not.toHaveProperty('resolution')
    const first = await video('pixverse/pixverse-c1-it2v', { firstFrame: img() })
    expect(first.input.media).toEqual([{ type: 'image_url', url: 'https://x.test/a.png' }])
    const pair = await video('pixverse/pixverse-v6-kf2v', { firstFrame: img(), lastFrame: img() })
    expect(pair.input.media.map((item) => item.type)).toEqual(['first_frame', 'last_frame'])
  })

  it('Vidu：素材都是 image，文生和参考按画幅给出 size', async () => {
    const pair = await video('vidu/viduq3-pro_start-end2video', {
      firstFrame: img(),
      lastFrame: img('https://x.test/b.png'),
    })
    expect(pair.input.media).toEqual([
      { type: 'image', url: 'https://x.test/a.png' },
      { type: 'image', url: 'https://x.test/b.png' },
    ])
    expect(pair.parameters).toEqual({
      watermark: false,
      resolution: '720P',
      duration: 5,
      audio: true,
    })
    const ref = await video('vidu/viduq4-preview_reference2video', {
      references: [img()],
      resolution: '4K',
      aspectRatio: '9:16',
    })
    expect(ref.parameters).toMatchObject({ resolution: '4K', size: '2160*3840' })
    expect(ref.parameters).not.toHaveProperty('audio')
  })

  it('MiniMax-H3：文生默认 16:9，参考素材用官方类型名', async () => {
    const text = await video('MiniMax/MiniMax-H3')
    expect(text.model).toBe('MiniMax/MiniMax-H3')
    expect(text.parameters).toEqual({
      watermark: false,
      resolution: '768P',
      ratio: '16:9',
      duration: 5,
    })
    const ref = await video('MiniMax/MiniMax-H3', {
      references: [img(), vid(), aud()],
      aspectRatio: 'auto',
    })
    expect(ref.input.media.map((item) => item.type)).toEqual([
      'image_url',
      'feature',
      'driving_audio',
    ])
    expect(ref.parameters.ratio).toBe('adaptive')
  })

  it('宿主替换执行器时，转售视频也经过它，平台请求体只在选原生提交时发出', async () => {
    const { ctx, fetch } = fakeContext([task])
    const seen: string[] = []
    const executor = {
      startVideo: async (request: { model: string }, submitNative?: () => Promise<string>) => {
        seen.push(request.model)
        return submitNative!()
      },
    }
    await expect(
      bailianAdapter.submit(
        {
          capability: 'video.generate',
          model: 'vidu/viduq3-pro_text2video',
          input: { prompt: '猫' },
        },
        { ...ctx, executor },
      ),
    ).resolves.toMatchObject({ remoteId: 't-1' })
    expect(seen).toEqual(['vidu/viduq3-pro_text2video'])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('本地素材先上传，再用 oss:// 地址提交', async () => {
    const policy = {
      data: {
        upload_host: 'https://oss.test',
        upload_dir: 'dir',
        oss_access_key_id: 'a',
        signature: 'b',
        policy: 'c',
        x_oss_object_acl: 'private',
        x_oss_forbid_overwrite: 'true',
      },
    }
    const { ctx, calls } = fakeContext([policy, {}, task])
    await bailianAdapter.submit(
      {
        capability: 'video.generate',
        model: 'vidu/viduq4-preview_img2video',
        input: { prompt: '', firstFrame: img('local') },
      },
      ctx,
    )
    const last = calls().at(-1)!
    expect(last.headers).toMatchObject({ 'X-DashScope-OssResourceResolve': 'enable' })
    expect((last.body as Body).input.media[0]!.url).toMatch(/^oss:\/\/dir\//)
  })

  it.each([
    ['kling/kling-v4-video-generation', { duration: 31 }],
    ['kling/kling-v3-turbo-video-generation', { resolution: '4K' }],
    ['kling/kling-v3-turbo-video-generation', { aspectRatio: 'auto' }],
    [
      'kling/kling-v4-omni-reference-video-generation',
      { references: [img()], extra: { reference_task_type: 'edit' } },
    ],
    ['kling/kling-v4-flash-video-generation', { resolution: '1080P' }],
    ['kling/kling-v4-flash-video-generation', { firstFrame: img(), lastFrame: img() }],
    [
      'kling/kling-v4-flash-omni-reference-video-generation',
      { references: [img()], extra: { keep_original_sound: true } },
    ],
    ['kling/kling-v4.5-preview-video-generation', { lastFrame: img() }],
    ['kling/kling-v4.5-preview-video-generation', { extra: { draft_id: 'draft-1' } }],
    [
      'kling/kling-v4.5-preview-video-generation',
      { prompt: '', resolution: '480P', extra: { draft_id: 'draft-1' } },
    ],
    [
      'kling/kling-v4.5-preview-video-generation',
      { prompt: '', duration: 5, extra: { draft_id: 'draft-1' } },
    ],
    ['pixverse/pixverse-v7-r2v', { references: [vid(), vid()], aspectRatio: 'auto' }],
    ['pixverse/pixverse-v7-r2v', { references: [img()], duration: -1 }],
    ['pixverse/pixverse-c1-r2v', { references: [vid()] }],
    ['vidu/viduq3-pro_start-end2video', { firstFrame: img(), lastFrame: img(), prompt: '' }],
    ['vidu/viduq3-drama_reference2video', { references: [img()], aspectRatio: '1:1' }],
    ['MiniMax/MiniMax-H3', { aspectRatio: 'auto' }],
  ])('%s 在提交前拒绝 %j', (model, input) => rejects('video.generate', model, input))
})

describe('转售图片模型', () => {
  it('可灵：组图用 series_amount，不发 n', async () => {
    const single = await image('kling/kling-v4-image-generation', {
      count: 2,
      references: [img()],
      extra: { aspectRatio: '3:4' },
    })
    expect(single.url).toContain('/image-generation/generation')
    expect(single.input.messages).toEqual([
      { role: 'user', content: [{ text: '猫' }, { image: 'https://x.test/a.png' }] },
    ])
    expect(single.parameters).toEqual({
      watermark: false,
      resolution: '2k',
      aspect_ratio: '3:4',
      n: 2,
    })
    const series = await image('kling/kling-v4-image-generation', {
      extra: { result_type: 'series', series_amount: 4 },
    })
    expect(series.parameters).toMatchObject({ result_type: 'series', series_amount: 4 })
    expect(series.parameters).not.toHaveProperty('n')
  })

  it('可灵长图：网页设计的参考图标明用途', async () => {
    const out = await image('kling/kling-v4-long-image-generation', {
      references: [img(), img('https://x.test/b.png')],
      extra: { skill: 'webpage' },
    })
    expect(out.input.messages[0]!.content.slice(1)).toEqual([
      { image: 'https://x.test/a.png', image_type: 'style' },
      { image: 'https://x.test/b.png', image_type: 'subject' },
    ])
    expect(out.parameters).toEqual({ watermark: false, skill: 'webpage', resolution: '1k' })
  })

  it('Vidu：固定尺寸、档位加画幅、自定义尺寸三种写法', async () => {
    const fixed = await image('vidu/vidu-image_reference2image', {
      resolution: '2K',
      extra: { aspectRatio: '16:9' },
    })
    expect(fixed.parameters).toEqual({ watermark: false, size: '2560*1440', n: 1 })
    const ratio = await image('vidu/viduq3.1-fast_reference2image', {
      extra: { aspectRatio: '8:1' },
    })
    expect(ratio.parameters).toEqual({
      watermark: false,
      resolution: '1K',
      aspect_ratio: '8:1',
      n: 1,
    })
    const custom = await image('vidu/vidu-i2.5-fos_reference2image', {
      count: 10,
      extra: { size: '1088x720', background: 'transparent' },
    })
    expect(custom.parameters).toMatchObject({ size: '1088*720', n: 10, background: 'transparent' })
    const free = await image('vidu/vidu-i2.5-fos_reference2image')
    expect(free.parameters).not.toHaveProperty('size')
  })

  it.each([
    ['kling/kling-v4-long-image-generation', {}],
    ['kling/kling-v4-long-image-generation', { extra: { skill: 'ecommerce' } }],
    ['kling/kling-v4-image-generation', { seed: 1 }],
    ['vidu/vidu-image_reference2image', { count: 2 }],
    ['vidu/vidu-image_reference2image', { extra: { size: '1000*1000' } }],
    ['vidu/vidu-i2.5-fos_reference2image', { extra: { size: '1000*1000' } }],
  ])('%s 在提交前拒绝 %j', (model, input) => rejects('image.generate', model, input))

  it('结果从 output.choices 读取，格式看地址扩展名', async () => {
    const { ctx } = fakeContext([
      {
        output: {
          task_status: 'SUCCEEDED',
          choices: [
            {
              message: {
                content: [
                  { type: 'image', image: 'https://x.test/1.png?a=1' },
                  { type: 'image', image: 'https://x.test/2.webp?a=1' },
                ],
              },
            },
          ],
        },
        usage: { image_count: 2 },
      },
    ])
    await expect(bailianAdapter.poll!('t-1', ctx)).resolves.toMatchObject({
      state: 'succeeded',
      outputs: [{ mime: 'image/png' }, { mime: 'image/webp' }],
      usage: { images: 2 },
    })
  })
})

// 2026-12-22 用未开通的账号实测：提交返回 200，任务随后以 InvalidParameter 失败
it('没开通的转售模型，失败信息说明去哪里开通', async () => {
  const { ctx } = fakeContext([
    {
      output: {
        task_status: 'FAILED',
        code: 'InvalidParameter',
        message:
          'The product is not activated, please confirm that you have activated products and try again after activation.',
      },
    },
  ])
  await expect(bailianAdapter.poll!('t-1', ctx)).resolves.toMatchObject({
    state: 'failed',
    error: { code: 'auth', message: expect.stringContaining('模型广场') },
  })
})
