import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 166000、非英文 71000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 尺寸由模型按内容决定，不收画幅。电商详情页须传 1–3 张商品图；网页设计最多一张风格图和一张主体图。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-long-image-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'kling/kling-v4-long-image-generation',
  id: 'kling/kling-v4-long-image-generation',
  title: '可灵 4.0 长图',
  description: '生成一张完整的电商详情页或网页设计长图。需先在百炼控制台开通可灵。',
  capabilities: ['image.generate'],
  limits: {
    promptMaxLength: 166000,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    count: { max: 1 },
    references: { max: 3 },
    customSize: false,
    negativePrompt: false,
    seed: false,
    media: {
      image: {
        mime: ['image/jpeg', 'image/png'],
        minEdge: 300,
        minRatio: 0.4,
        maxRatio: 2.5,
        maxMB: 30,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      skill: {
        title: '长图类型',
        description: '可灵长图必选：ecommerce 电商详情页，webpage 网页设计',
        type: 'string',
        enum: ['ecommerce', 'webpage'],
      },
      length: {
        title: '详情页长度',
        description: '仅电商详情页：short 约 2–5 个模块，medium 约 6–10 个，long 约 11–18 个',
        type: 'string',
        enum: ['short', 'medium', 'long'],
        default: 'medium',
      },
      image_type: {
        title: '参考图用途',
        description: '仅网页设计且只传一张参考图时生效；传两张时第一张是风格、第二张是主体',
        type: 'string',
        enum: ['style', 'subject'],
        default: 'subject',
      },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  channels: [
    {
      channel: 'bailian',
      id: 'kling/kling-v4-long-image-generation',
      protocol: 'kling-long-image',
    },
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
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kling-long-image-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
