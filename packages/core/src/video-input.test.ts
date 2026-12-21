import { describe, expect, it } from 'vite-plus/test'
import {
  videoModelProblem,
  videoReferenceProblem,
  videoReferencePrompt,
  videoReferenceTokens,
  videoTaskOverrides,
} from './video-input'
import type { ModelInfo } from './provider'

const counts = { image: 2, video: 1, audio: 1 }
const model: ModelInfo = {
  id: 'seedance',
  title: 'Seedance',
  capabilities: ['video.generate'],
  limits: { optionalVideoPrompt: true, referenceMedia: { video: 3, audio: 3, audioOnly: false } },
}
describe('视频参考编号和预检', () => {
  it('平台转换保持种类和编号，保留邮件、转义、普通元素引用', () => {
    const text = '@图片2 跟随 @video1，使用 @音频1；@林夏 a@image1.com \\@image1 @@video1'
    expect(videoReferenceTokens(text).map((t) => [t.kind, t.index])).toEqual([
      ['image', 2],
      ['video', 1],
      ['audio', 1],
    ])
    expect(videoReferencePrompt(text, 'ark')).toBe(
      '@图片2 跟随 @视频1，使用 @音频1；@林夏 a@image1.com \\@image1 @@video1',
    )
    expect(videoReferencePrompt(text, 'bailian')).toBe(
      '图2 跟随 视频1，使用 音频1；@林夏 a@image1.com \\@image1 @@video1',
    )
    expect(videoReferencePrompt(text, 'minimax')).toBe(
      '图片2 跟随 视频1，使用 音频1；@林夏 a@image1.com \\@image1 @@video1',
    )
    expect(videoReferenceProblem('@image2 @video1 @audio1', counts)).toBeNull()
    expect(videoReferenceProblem('@video3', { ...counts, video: 2 }, 'minimax-video')).toBe(
      '引用 视频3 超出当前视频数量（2 段）',
    )
    expect(videoReferenceProblem('@image3', counts)).toBe('引用 @image3 超出当前图片数量（2 张）')
  })
  it('音频单独参考、编辑模式、空提示词与具体画幅按模型前置校验', () => {
    const params = { mode: 'reference', model: 'p:m' }
    expect(videoModelProblem(model, params, { image: 0, video: 0, audio: 1 }, '节拍')).toContain(
      '搭配',
    )
    expect(videoModelProblem(model, params, counts, '')).toBeNull()
    expect(videoModelProblem(model, { mode: 'text' }, counts, '')).toContain('提示词为空')
    const promptRequired = { ...model, limits: { referenceMedia: model.limits!.referenceMedia! } }
    expect(videoModelProblem(promptRequired, params, counts, '')).toContain('提示词为空')
    expect(
      videoModelProblem(promptRequired, { mode: 'text' }, { image: 0, video: 0, audio: 0 }, ''),
    ).toContain('提示词为空')
    expect(
      videoModelProblem(
        model,
        { ...params, extra: { omni_reference_task_type: 'edit' } },
        { image: 1, video: 0, audio: 0 },
        '编辑',
      ),
    ).toContain('需要参考视频')
    expect(
      videoModelProblem(
        { ...model, id: 'MiniMax-H3-Lite' },
        { ...params, aspectRatio: 'auto' },
        counts,
        'p',
      ),
    ).toContain('具体画幅')
    expect(
      videoModelProblem(
        { ...model, id: 'MiniMax-H3' },
        { ...params, aspectRatio: 'auto' },
        counts,
        'p',
      ),
    ).toBeNull()
    expect(videoModelProblem(model, { mode: 'image' }, counts, '@image1')).toContain('超出')
  })
})

it('模型声明的输入模式在运行前阻断；服务端仍校验最终编号', () => {
  const limits = { ...model.limits, videoModes: ['text', 'image', 'frames', 'reference'] as const }
  expect(videoModelProblem({ ...model, limits }, { mode: 'lastFrame' }, counts, '结束')).toBe(
    'Seedance 不支持「仅尾帧」模式，请更换模式或模型',
  )
  expect(
    videoModelProblem(model, { mode: 'reference' }, { image: 0, video: 1, audio: 0 }, '@image1'),
  ).toContain('超出')
  expect(
    videoModelProblem(
      { ...model, id: 'MiniMax-H3' },
      { mode: 'reference' },
      { image: 0, video: 2, audio: 0 },
      '@video3',
    ),
  ).toBe('引用 视频3 超出当前视频数量（2 段）')
  expect(
    videoModelProblem(model, { mode: 'reference' }, { image: 0, video: 1, audio: 0 }, '@image1', {
      deferReferenceCounts: true,
    }),
  ).toBeNull()
})

it('Seedance 2.5 草稿模式只允许 480p', () => {
  const seedance: ModelInfo = {
    ...model,
    id: 'doubao-seedance-2-5-260628',
  }
  const params = (resolution: unknown, draft = true) => ({
    mode: 'text',
    resolution,
    extra: { draft },
  })
  expect(videoModelProblem(seedance, params('720p'), counts, '预览')).toBe(
    '草稿模式只支持 480p，当前是 720p',
  )
  // 留空表示跟平台默认，也不是 480p
  expect(videoModelProblem(seedance, params(''), counts, '预览')).toBe(
    '草稿模式只支持 480p，当前是 默认分辨率',
  )
  expect(videoModelProblem(seedance, params('480p'), counts, '预览')).toBeNull()
  // 未勾草稿时不拦；非 Seedance 2.5 模型不做这项预检（运行时由平台原始报错说明）
  expect(videoModelProblem(seedance, params('720p', false), counts, '预览')).toBeNull()
  expect(videoModelProblem(model, params('720p'), counts, '预览')).toBeNull()
})

it.each([
  ['ark:doubao-seedance-2-5-260628', 'image'],
  ['ark-plan:doubao-seedance-2.5', 'image'],
  ['ark:doubao-seedance-2-6-261215', 'frames'],
])('%s 的 %s 模式跟随首帧画幅、自动时长取 -1', (model, mode) => {
  expect(
    videoTaskOverrides({
      model,
      mode,
      extra: { adaptive_duration: true },
    }),
  ).toEqual({ duration: -1, aspectRatio: 'auto' })
})

describe('视频输出格式', () => {
  const v25: ModelInfo = {
    id: 'doubao-seedance-2-5-260628',
    title: 'Seedance 2.5',
    capabilities: ['video.generate'],
    limits: { outputFormats: ['mp4', 'mov'] },
  }
  const v20: ModelInfo = {
    id: 'doubao-seedance-2-0-260128',
    title: 'Seedance 2.0',
    capabilities: ['video.generate'],
    limits: { outputFormats: ['mp4'] },
  }
  const params = (format: string) => ({
    model: v20.id,
    extra: { output_format: format },
  })

  it('只有声明了的格式能提交，其余在运行前说清可选值', () => {
    expect(videoModelProblem(v20, params('mov'), { image: 0, video: 0, audio: 0 }, '海边')).toBe(
      'Seedance 2.0 不支持 mov 输出，请改用 mp4',
    )
    expect(
      videoModelProblem(v20, params('mp4'), { image: 0, video: 0, audio: 0 }, '海边'),
    ).toBeNull()
    expect(
      videoModelProblem(
        v25,
        { model: v25.id, extra: { output_format: 'mov' } },
        { image: 0, video: 0, audio: 0 },
        '海边',
      ),
    ).toBeNull()
  })
})

describe('videoTaskOverrides 百炼 wan3.0 分支', () => {
  it('adaptive_duration 为 true 时把时长交给模型', () => {
    const model = 'bailian:wan3.0-video'
    expect(videoTaskOverrides({ model, extra: { adaptive_duration: true } })).toEqual({
      duration: -1,
    })
  })

  it('prime 变体或没开启自适应时返回空对象', () => {
    expect(videoTaskOverrides({ model: 'bailian:wan3.0-video-prime' })).toEqual({})
    expect(
      videoTaskOverrides({
        model: 'qwen-plan:wan3.0-video',
        extra: { reference_task_type: 'edit' },
      }),
    ).toEqual({ duration: -1, aspectRatio: 'auto' })
    expect(videoTaskOverrides({ model: 'bailian:wan3.0-video' })).toEqual({})
    expect(
      videoTaskOverrides({
        model: 'bailian:wan3.0-video',
        extra: { adaptive_duration: false },
      }),
    ).toEqual({})
  })
})
