import type { ModelDeclaration } from '@modelbay/core'

// 参考图合计不超过 50 MB，由平台检查。
// 尺寸都不填时由模型决定。蒙版编辑（mask）未接入。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/vidu-image-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'vidu/vidu-i2.5-solis_reference2image',
  id: 'vidu/vidu-i2.5-solis_reference2image',
  title: 'Vidu I2.5 Solis',
  description:
    '文生图、参考图生图和图片编辑，支持自定义尺寸、画质档位和透明背景，一次最多 10 张。需先在百炼控制台开通 Vidu。',
  capabilities: ['image.generate'],
  limits: {
    promptMaxLength: 32000,
    aspectRatios: [
      'auto',
      '1:1',
      '1:2',
      '2:1',
      '4:3',
      '3:4',
      '16:9',
      '9:16',
      '3:2',
      '2:3',
      '21:9',
      '9:21',
    ],
    resolutions: ['1K', '2K', '4K'],
    count: { max: 10 },
    references: { max: 16 },
    customSize: { min: 16, max: 3840, multiple: 16 },
    image: {
      resolutionRequiresAspectRatio: true,
      size: {
        minPixels: 655360,
        maxPixels: 8294400,
        minRatio: 0.3333333333333333,
        maxRatio: 3,
        auto: true,
      },
    },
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
  optionsSchema: {
    type: 'object',
    properties: {
      size: {
        title: '自定义尺寸',
        description: '宽*高，边长为 16 的倍数且不超过 3840，或 auto；填写后忽略画幅和分辨率',
        type: 'string',
      },
      quality: {
        title: '画质',
        type: 'string',
        enum: ['auto', 'Lite', 'Std', 'Pro', 'Prime', 'Ultra'],
        default: 'auto',
      },
      background: {
        title: '背景',
        description: 'transparent 需要 png 或 webp',
        type: 'string',
        enum: ['auto', 'opaque', 'transparent'],
        default: 'auto',
      },
      output_format: {
        title: '输出格式',
        type: 'string',
        enum: ['png', 'jpeg', 'webp'],
        default: 'png',
      },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  channels: [
    { channel: 'bailian', id: 'vidu/vidu-i2.5-solis_reference2image', protocol: 'vidu-image' },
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
