import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen-image-2.0-pro',
  id: 'qwen-image-2.0-pro',
  title: 'qwen-image-2.0-pro',
  capabilities: ['image.generate'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-image-edit-api
  // 2026-12-18 核对 2.0 系列图像张数、参考图、总像素和随机种子。
  limits: {
    resolutions: ['1K', '2K'],
    count: { max: 6 },
    references: { max: 3 },
    seed: { min: 0, max: 2147483647 },
    image: { size: { minPixels: 262144, maxPixels: 4194304, auto: true } },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      negative_prompt: { title: '反向提示词', type: 'string' },
      size: { title: '自定义尺寸', type: 'string' },
      prompt_extend: { title: '提示词扩写', type: 'boolean' },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  channels: [
    {
      channel: 'bailian-plan',
      id: 'qwen-image-2.0-pro',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'qwen-image-2.0-pro',
      agentOnly: true,
      teamOnly: true,
      source: qwenTeamSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-image-api',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-image-api',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
