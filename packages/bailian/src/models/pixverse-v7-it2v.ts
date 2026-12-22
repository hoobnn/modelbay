import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-image-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'pixverse/pixverse-v7-it2v',
  id: 'pixverse/pixverse-v7-it2v',
  title: 'PixVerse V7 首帧生视频',
  description: '首帧生视频，3–60 秒，可带声音。需先在百炼控制台开通 PixVerse。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 20000,
    resolutions: ['480P', '720P', '1080P', '2K'],
    duration: { min: 3, max: 60, default: 5 },
    videoModes: ['image'],
    references: { max: 0 },
    optionalVideoPrompt: true,
    defaultResolution: '720P',
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/webp'], maxEdge: 10000, maxMB: 20 },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'pixverse/pixverse-v7-it2v', protocol: 'pixverse' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-image-to-video-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
