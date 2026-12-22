import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-reference-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'pixverse/pixverse-c1-r2v',
  id: 'pixverse/pixverse-c1-r2v',
  title: 'PixVerse C1 参考生视频',
  description: '面向打斗、特效和多宫格的参考图生视频，1–15 秒。需先在百炼控制台开通 PixVerse。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 5000,
    aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '3:2', '2:3', '21:9'],
    resolutions: ['360P', '540P', '720P', '1080P'],
    duration: { min: 1, max: 15, default: 5 },
    videoModes: ['reference'],
    references: { max: 7 },
    defaultResolution: '720P',
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/webp'], maxEdge: 10000, maxMB: 20 },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'pixverse/pixverse-c1-r2v', protocol: 'pixverse-size' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-reference-to-video-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
