import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-keyframe-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'pixverse/pixverse-v6-kf2v',
  id: 'pixverse/pixverse-v6-kf2v',
  title: 'PixVerse V6 首尾帧生视频',
  description:
    '通用场景的首尾帧生视频，1–15 秒；V7 没有首尾帧型号。需先在百炼控制台开通 PixVerse。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 5000,
    resolutions: ['360P', '540P', '720P', '1080P'],
    duration: { min: 1, max: 15, default: 5 },
    videoModes: ['frames'],
    references: { max: 0 },
    defaultResolution: '720P',
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/webp'], maxEdge: 10000, maxMB: 20 },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'pixverse/pixverse-v6-kf2v', protocol: 'pixverse' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-keyframe-to-video-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
