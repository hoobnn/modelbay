import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 26000、非英文 11000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference（2026-12-25 核对）
export default {
  canonicalId: 'kling/kling-v4-flash-video-generation',
  id: 'kling/kling-v4-flash-video-generation',
  title: '可灵 4.0 Flash 视频',
  description: '文生或首帧生视频，3–20 秒，只有 720P，固定生成声音。需先在百炼控制台开通可灵。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 26000,
    aspectRatios: ['auto', '21:9', '16:9', '9:16', '1:1'],
    resolutions: ['720P'],
    defaultResolution: '720P',
    duration: { min: 3, max: 20 },
    videoModes: ['text', 'image'],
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
    },
  },
  channels: [
    { channel: 'bailian', id: 'kling/kling-v4-flash-video-generation', protocol: 'kling' },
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
