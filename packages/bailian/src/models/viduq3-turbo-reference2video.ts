import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-reference-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/viduq3-turbo_reference2video',
  id: 'vidu/viduq3-turbo_reference2video',
  title: 'Vidu Q3 Turbo 参考生视频',
  description: '参考图生视频，1–16 秒，可带声音。需先在百炼控制台开通 Vidu。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 5000,
    resolutions: ['540P', '720P', '1080P'],
    defaultResolution: '720P',
    duration: { min: 1, max: 16, default: 5 },
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
    videoModes: ['reference'],
    references: { max: 7 },
    media: {
      image: {
        mime: ['image/jpeg', 'image/png', 'image/webp'],
        minRatio: 0.25,
        maxRatio: 4,
        maxMB: 50,
      },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'vidu/viduq3-turbo_reference2video', protocol: 'vidu' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-reference-to-video-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
