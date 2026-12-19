import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/deepseek-v4.1-flash-1017',
  id: 'deepseek-v4.1-flash-1017',
  title: 'DeepSeek V4.1 Flash 1017',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash （2026-12-15 核对）
  // 快照 1017 的「上下文限制」列出上下文长度 1000000、最大输入长度 1000000、最大输出长度 393216。
  // 官方要求调用快照时指定完整 ID，不能通过别名解析回滚动版本。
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
    { channel: 'bailian', id: 'deepseek-v4.1-flash-1017' },
    {
      channel: 'bailian-plan',
      id: 'deepseek-v4.1-flash-1017',
      agentOnly: true,
      omitOptions: ['image_detail'],
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'deepseek-v4.1-flash-1017',
      agentOnly: true,
      omitOptions: ['image_detail'],
      source: qwenPersonalSource,
    },
  ],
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
