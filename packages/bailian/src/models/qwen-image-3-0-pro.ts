import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen-image-3.0-pro',
  id: 'qwen-image-3.0-pro',
  title: 'qwen-image-3.0-pro',
  capabilities: ['image.generate'],
  limits: {
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'],
    resolutions: ['1K', '2K'],
    count: { max: 6 },
    references: { max: 3 },
    seed: { min: 0, max: 2147483647 },
    image: {
      referenceForbiddenOptions: { prompt_extend_mode: ['agent'] },
      resolutionRequiresAspectRatio: true,
      size: { minPixels: 262144, maxPixels: 4194304, minRatio: 0.125, maxRatio: 8, auto: true },
    },
  },
  optionsSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      negative_prompt: { title: '反向提示词', placeholder: '不希望出现的内容', type: 'string' },
      size: {
        title: '自定义尺寸',
        placeholder: '如 2048*2048 或 auto',
        description: '留空用画幅 / 分辨率；填写后优先于画幅和分辨率',
        type: 'string',
      },
      prompt_extend: { title: '提示词扩写', type: 'boolean' },
      prompt_extend_mode: {
        title: '扩写方式',
        labels: { direct: '直接增强', agent: '智能体增强（仅文生图）' },
        type: 'string',
        enum: ['direct', 'agent'],
      },
      enable_thinking: { title: '思考模式', type: 'boolean' },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  default: true,
  channels: [
    { channel: 'bailian', id: 'qwen-image-3.0-pro' },
    {
      channel: 'bailian-plan',
      id: 'qwen-image-3.0-pro',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    { channel: 'qwen-plan', id: 'qwen-image-3.0-pro', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: ['qwen'] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/image-model', checkedAt: '2026-11-05' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/image-model', checkedAt: '2026-11-05' },
} satisfies ModelDeclaration
