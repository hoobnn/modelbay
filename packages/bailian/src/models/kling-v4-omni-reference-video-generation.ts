import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 26000、非英文 11000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 图片、视频、主体、音色合计不超过 15 个；主体和音色只能用官方库里的 ID。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'kling/kling-v4-omni-reference-video-generation',
  id: 'kling/kling-v4-omni-reference-video-generation',
  title: '可灵 4.0 全能参考视频',
  description:
    '参考图片、视频生成视频，或编辑一段视频，3–30 秒，最高 4K，固定生成声音。需先在百炼控制台开通可灵。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 26000,
    aspectRatios: ['auto', '21:9', '16:9', '9:16', '1:1'],
    resolutions: ['720P', '1080P', '4K'],
    defaultResolution: '1080P',
    duration: { min: 3, max: 30 },
    videoModes: ['image', 'lastFrame', 'frames', 'reference'],
    references: { max: 10 },
    referenceMedia: { video: 5, audio: 0 },
    negativePrompt: false,
    seed: false,
    audio: false,
    media: {
      image: {
        mime: ['image/jpeg', 'image/png'],
        minEdge: 300,
        minRatio: 0.4,
        maxRatio: 2.5,
        maxMB: 30,
      },
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        minEdge: 700,
        maxEdge: 4553,
        maxPixels: 8294400,
        minRatio: 0.4,
        maxRatio: 2.5,
        minDuration: 3,
        maxDuration: 30,
        totalDurationMax: 30,
        minFrameRate: 24,
        maxFrameRate: 60,
        maxMB: 300,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      reference_task_type: {
        title: '任务类型',
        description: 'edit 编辑第一段参考视频，其余素材作参考',
        type: 'string',
        enum: ['auto', 'reference', 'edit'],
        default: 'auto',
      },
      watermark: { title: '水印', type: 'boolean' },
      element_list: {
        title: '官方主体',
        description: '最多 7 个官方主体 ID，提示词里用 <<<element_1>>> 引用',
        type: 'array',
        maxItems: 7,
        items: {
          type: 'object',
          required: ['element_id'],
          properties: { element_id: { type: 'integer' } },
        },
      },
      voice_list: {
        title: '官方音色',
        description: '最多 3 个官方音色 ID，提示词里用 <<<voice_1>>> 引用',
        type: 'array',
        maxItems: 3,
        items: {
          type: 'object',
          required: ['voice_id'],
          properties: { voice_id: { type: 'string' } },
        },
      },
    },
  },
  channels: [
    { channel: 'bailian', id: 'kling/kling-v4-omni-reference-video-generation', protocol: 'kling' },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
