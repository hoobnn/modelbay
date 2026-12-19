import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/deepseek-v4.1-flash',
  id: 'deepseek-v4.1-flash',
  title: 'deepseek-v4.1-flash',
  capabilities: ['text.chat'],
  // 输入模态 Text、Image，看图支持；Function Calling 与结构化输出都支持。
  features: ['tools', 'vision', 'structured'],
  description: '百炼自营的 DeepSeek V4.1 Flash，文本与图片输入；支持联网搜索（enable_search）',
  // 上下文与上下限：https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash
  // 「上下文限制」表：上下文长度 1000000、最大输入长度 1000000、最大输出长度 393216，
  // 2026-12-15 核对原文。
  contextWindow: 1000000,
  maxInputTokens: 1000000,
  maxOutputTokens: 393216,
  // https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash（2026-12-19 核对）
  // 图片精度仅列出滚动版和 1017，套餐文档未列出此选项。
  optionsSchema: {
    type: 'object',
    properties: {
      image_detail: {
        title: '图片处理精度',
        type: 'string',
        enum: ['auto', 'low', 'high', 'original'],
        description: '用于每张输入图片的 image_url.detail，original 与 high 的处理策略相同。',
      },
    },
  },
  channels: [
    { channel: 'bailian', id: 'deepseek-v4.1-flash' },
    {
      channel: 'bailian-plan',
      id: 'deepseek-v4.1-flash',
      agentOnly: true,
      omitOptions: ['image_detail'],
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'deepseek-v4.1-flash',
      agentOnly: true,
      omitOptions: ['image_detail'],
      source: qwenPersonalSource,
    },
  ],
  // 快照有独立的渠道 ID，不能作为滚动版的别名。
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash',
      checkedAt: '2026-12-15',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash',
    checkedAt: '2026-12-19',
  },
} satisfies ModelDeclaration
