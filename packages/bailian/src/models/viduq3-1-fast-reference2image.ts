import type { ModelDeclaration } from '@modelbay/core'

// 参考图合计不超过 50 MB，由平台检查。
// 分辨率必填，这里默认 1K。seed 不生效。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/viduq3.1-fast_reference2image',
  id: 'vidu/viduq3.1-fast_reference2image',
  title: 'Vidu Q3.1 Fast 图像',
  description: '快速文生图、参考图生图和图片编辑，可选画幅最多。需先在百炼控制台开通 Vidu。',
  capabilities: ['image.generate'],
  limits: {
    promptMaxLength: 5000,
    aspectRatios: [
      'auto',
      '1:1',
      '2:3',
      '3:2',
      '3:4',
      '4:3',
      '4:5',
      '5:4',
      '9:16',
      '16:9',
      '21:9',
      '1:4',
      '4:1',
      '1:8',
      '8:1',
    ],
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
    count: { max: 1 },
    references: { max: 14 },
    customSize: false,
    negativePrompt: false,
    seed: false,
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
  channels: [
    { channel: 'bailian', id: 'vidu/viduq3.1-fast_reference2image', protocol: 'vidu-ratio' },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-image-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
