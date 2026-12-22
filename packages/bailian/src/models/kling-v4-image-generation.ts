import type { ModelDeclaration } from '@modelbay/core'

// 提示词上限按语种折算：英文 50000、非英文 21000，混写按比例相加不超过 1；这里取英文上限，其余由平台检查。
// 参考图和主体合计不超过 10 个。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/kling-image-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'kling/kling-v4-image-generation',
  id: 'kling/kling-v4-image-generation',
  title: '可灵 4.0 图像',
  description: '文生图、多图参考和关联组图，最高 8K。需先在百炼控制台开通可灵。',
  capabilities: ['image.generate'],
  limits: {
    promptMaxLength: 50000,
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'],
    resolutions: ['2K', '4K', '8K'],
    defaultResolution: '2K',
    count: { max: 9 },
    references: { max: 10 },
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
      result_type: {
        title: '出图方式',
        description: 'series 生成相互关联的组图，张数由 series_amount 决定',
        type: 'string',
        enum: ['single', 'series'],
        default: 'single',
      },
      series_amount: { title: '组图张数', type: 'integer', minimum: 2, maximum: 10, default: 4 },
      watermark: { title: '水印', type: 'boolean' },
      element_list: {
        title: '官方主体',
        description: '最多 10 个官方主体 ID，提示词里用 <<<element_1>>> 引用',
        type: 'array',
        maxItems: 10,
        items: {
          type: 'object',
          required: ['element_id'],
          properties: { element_id: { type: 'integer' } },
        },
      },
    },
  },
  channels: [
    { channel: 'bailian', id: 'kling/kling-v4-image-generation', protocol: 'kling-image' },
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
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kling-image-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
