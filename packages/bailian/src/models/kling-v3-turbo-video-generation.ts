import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-video-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'kling/kling-v3-turbo-video-generation',
  id: 'kling/kling-v3-turbo-video-generation',
  title: '可灵 3.0 Turbo 视频',
  description: '文生或首帧生视频，3–15 秒，单价低于 4.0，固定生成声音。需先在百炼控制台开通可灵。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 2500,
    aspectRatios: ['16:9', '9:16', '1:1'],
    resolutions: ['720P', '1080P'],
    defaultResolution: '1080P',
    duration: { min: 3, max: 15 },
    videoModes: ['text', 'image'],
    references: { max: 0 },
    negativePrompt: false,
    seed: false,
    audio: false,
    media: {
      image: {
        mime: ['image/jpeg', 'image/png'],
        minEdge: 300,
        maxEdge: 8000,
        minRatio: 0.4,
        maxRatio: 2.5,
        maxMB: 10,
      },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [
    { channel: 'bailian', id: 'kling/kling-v3-turbo-video-generation', protocol: 'kling' },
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
