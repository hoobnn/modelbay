import type { ModelDeclaration } from '@modelbay/core'

// 参考图合计不超过 50 MB，由平台检查。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-reference-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/viduq4-preview_reference2video',
  id: 'vidu/viduq4-preview_reference2video',
  title: 'Vidu Q4 Preview 参考生视频',
  description: '最多 15 张参考图生视频，3–16 秒，最高 4K，无声。需先在百炼控制台开通 Vidu。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 20000,
    resolutions: ['540P', '720P', '1080P', '2K', '4K'],
    defaultResolution: '720P',
    duration: { min: 3, max: 16, default: 5 },
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
    videoModes: ['reference'],
    references: { max: 15 },
    media: {
      image: {
        mime: ['image/jpeg', 'image/png', 'image/webp'],
        minRatio: 0.25,
        maxRatio: 4,
        maxMB: 50,
      },
    },
    audio: false,
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'vidu/viduq4-preview_reference2video', protocol: 'vidu' }],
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
