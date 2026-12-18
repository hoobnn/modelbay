import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/wan2.7-image-pro',
  id: 'wan2.7-image-pro',
  title: 'wan2.7-image-pro',
  capabilities: ['image.generate'],
  limits: {
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'],
    resolutions: ['1K', '2K', '4K'],
    count: { max: 4 },
    references: { max: 9 },
    seed: { min: 0, max: 2147483647 },
    promptMaxLength: 5000,
    image: {
      referenceResolutions: ['1K', '2K'],
      sequential: { option: 'enable_sequential', maxCount: 12, resolutions: ['1K', '2K'] },
      size: {
        minPixels: 589824,
        maxPixels: 16777216,
        maxPixelsWithReferences: 4194304,
        maxPixelsSequential: 4194304,
        minRatio: 0.125,
        maxRatio: 8,
        tiers: ['1K', '2K', '4K'],
      },
    },
  },
  optionsSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      negative_prompt: { title: '反向提示词', placeholder: '不希望出现的内容', type: 'string' },
      prompt_extend: {
        title: '提示词扩写',
        description: '由模型自动润色、补充提示词',
        type: 'boolean',
      },
      thinking_mode: { title: '思考模式', type: 'boolean' },
      enable_sequential: {
        title: '组图模式',
        description: '最多 12 张、最高 2K；张数为最大数量，实际张数由模型决定',
        type: 'boolean',
      },
      size: {
        title: '自定义尺寸',
        placeholder: '如 3840*2160',
        description: '留空用画幅 / 分辨率；填写后优先于画幅和分辨率',
        type: 'string',
      },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  channels: [
    { channel: 'bailian', id: 'wan2.7-image-pro' },
    {
      channel: 'bailian-plan',
      id: 'wan2.7-image-pro',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    { channel: 'qwen-plan', id: 'wan2.7-image-pro', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/models', checkedAt: '2026-11-05' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/models', checkedAt: '2026-11-05' },
} satisfies ModelDeclaration
