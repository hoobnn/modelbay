import type { ModelDeclaration } from '@modelbay/core'

// 参考图合计不超过 50 MB，由平台检查。
// 官方只收固定的像素尺寸，按分辨率和画幅选；都不填时平台默认 1024*1024。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/vidu-image-pro_reference2image',
  id: 'vidu/vidu-image-pro_reference2image',
  title: 'Vidu Image Pro',
  description:
    '文生图、参考图生图和图片编辑的高规格型号，擅长中英文字渲染。需先在百炼控制台开通 Vidu。',
  capabilities: ['image.generate'],
  limits: {
    promptMaxLength: 5000,
    aspectRatios: ['1:1', '1:2', '2:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9', '9:21'],
    resolutions: ['1K', '2K', '4K'],
    count: { max: 1 },
    references: { max: 14 },
    customSize: false,
    negativePrompt: false,
    seed: { min: 0, max: 2147483647 },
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
    { channel: 'bailian', id: 'vidu/vidu-image-pro_reference2image', protocol: 'vidu-image' },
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
