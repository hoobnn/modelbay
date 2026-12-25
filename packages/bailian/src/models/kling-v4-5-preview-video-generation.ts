import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 52000、非英文 22000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference（2026-12-25 核对）
export default {
  canonicalId: 'kling/kling-v4.5-preview-video-generation',
  id: 'kling/kling-v4.5-preview-video-generation',
  title: '可灵 4.5 Preview 视频',
  description:
    '文生、首帧或首尾帧生视频，3–45 秒，固定生成声音；480P 是低价样片，选中后可转成 1080P 正片。需先在百炼控制台开通可灵。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 52000,
    aspectRatios: ['auto', '21:9', '16:9', '9:16', '1:1', '4:3', '3:4'],
    resolutions: ['480P', '1080P'],
    defaultResolution: '1080P',
    duration: { min: 3, max: 45 },
    videoModes: ['text', 'image', 'frames'],
    references: { max: 0 },
    optionalVideoPrompt: true,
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
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      watermark: { title: '水印', type: 'boolean' },
      draft_id: {
        title: '样片 ID',
        description:
          '把 14 天内生成的 480P 样片转成 1080P 正片；提示词、素材、时长和画幅沿用样片，不能再传',
        type: 'string',
        minLength: 1,
      },
    },
  },
  channels: [
    {
      channel: 'bailian',
      id: 'kling/kling-v4.5-preview-video-generation',
      protocol: 'kling-resolution',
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
