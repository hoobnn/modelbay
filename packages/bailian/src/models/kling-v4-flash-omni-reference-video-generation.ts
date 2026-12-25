import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 26000、非英文 11000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 图片、视频、主体合计不超过 15 个；主体可用官方库或主体创建接口的 ID，不支持音色。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference（2026-12-25 核对）
export default {
  canonicalId: 'kling/kling-v4-flash-omni-reference-video-generation',
  id: 'kling/kling-v4-flash-omni-reference-video-generation',
  title: '可灵 4.0 Flash 全能参考视频',
  description:
    '文生、首尾帧或参考图片、视频生成视频，或编辑一段视频，3–20 秒，只有 720P，默认生成声音。需先在百炼控制台开通可灵。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 26000,
    aspectRatios: ['auto', '21:9', '16:9', '9:16', '1:1'],
    resolutions: ['720P'],
    defaultResolution: '720P',
    duration: { min: 3, max: 20 },
    videoModes: ['text', 'image', 'lastFrame', 'frames', 'reference'],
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
        maxDuration: 20,
        totalDurationMax: 20,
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
        title: '主体',
        description: '最多 7 个主体 ID，其中视频角色主体最多 3 个，提示词里用 <<<element_1>>> 引用',
        type: 'array',
        maxItems: 7,
        items: {
          type: 'object',
          required: ['element_id'],
          properties: { element_id: { type: 'integer' } },
        },
      },
      keep_original_sound: {
        title: '保留原声',
        description: '不生成新声音，保留待编辑视频或第一段参考视频的原声；需要参考视频',
        type: 'boolean',
      },
    },
  },
  channels: [
    {
      channel: 'bailian',
      id: 'kling/kling-v4-flash-omni-reference-video-generation',
      protocol: 'kling',
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-25',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
