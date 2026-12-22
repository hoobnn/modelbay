import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/viduq3-pro-fast_img2video',
  id: 'vidu/viduq3-pro-fast_img2video',
  title: 'Vidu Q3 Pro Fast 首帧生视频',
  description: '首帧生视频，1–16 秒，单价低于 Q3 Pro。需先在百炼控制台开通 Vidu。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 5000,
    resolutions: ['720P', '1080P'],
    defaultResolution: '720P',
    duration: { min: 1, max: 16, default: 5 },
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    videoModes: ['image'],
    references: { max: 0 },
    optionalVideoPrompt: true,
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
  channels: [{ channel: 'bailian', id: 'vidu/viduq3-pro-fast_img2video', protocol: 'vidu' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-to-video-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
