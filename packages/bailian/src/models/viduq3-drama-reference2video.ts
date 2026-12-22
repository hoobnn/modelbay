import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-reference-to-video-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/viduq3-drama_reference2video',
  id: 'vidu/viduq3-drama_reference2video',
  title: 'Vidu Q3 剧集参考生视频',
  description:
    '面向短剧和漫剧的参考图生视频，2–15 秒，固定生成声音；实际时长可能随分镜数量调整。需先在百炼控制台开通 Vidu。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 5000,
    resolutions: ['720P', '1080P'],
    defaultResolution: '1080P',
    duration: { min: 2, max: 15, default: 5 },
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
    aspectRatios: ['16:9', '9:16'],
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
    audio: false,
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'vidu/viduq3-drama_reference2video', protocol: 'vidu' }],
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
