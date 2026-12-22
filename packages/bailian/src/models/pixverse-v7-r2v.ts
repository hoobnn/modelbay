import type { ModelDeclaration } from '@modelbay/core'

// 自适应画幅和时长只在恰好有一段参考视频时可用，由适配器检查。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/pixverse-reference-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'pixverse/pixverse-v7-r2v',
  id: 'pixverse/pixverse-v7-r2v',
  title: 'PixVerse V7 参考生视频',
  description: '参考图片、视频和音频生视频，3–60 秒。需先在百炼控制台开通 PixVerse。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 20000,
    aspectRatios: ['auto', '16:9', '4:3', '1:1', '3:4', '9:16', '3:2', '2:3', '21:9'],
    resolutions: ['480P', '720P', '1080P', '2K'],
    duration: { min: 3, max: 60, adaptive: -1, default: 5 },
    videoModes: ['reference'],
    references: { max: 30 },
    referenceMedia: { video: 5, audio: 5, audioOnly: true },
    defaultResolution: '720P',
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/webp'], maxEdge: 10000, maxMB: 10 },
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        maxEdge: 1920,
        minDuration: 3,
        maxDuration: 30,
        totalDurationMax: 30,
        maxMB: 50,
      },
      audio: {
        mime: ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav'],
        minDuration: 3,
        maxDuration: 30,
        totalDurationMax: 30,
        maxMB: 15,
      },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'pixverse/pixverse-v7-r2v', protocol: 'pixverse' }],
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
