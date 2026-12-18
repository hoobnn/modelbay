import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/deepseek-v4-flash-0731',
  id: 'deepseek-v4-flash-0731',
  title: 'deepseek-v4-flash-0731',
  capabilities: ['text.chat'],
  features: ['tools', 'structured'],
  // https://platform.qianwenai.com/docs/models/deepseek-v4-flash-0731 （2026-12-18 核对）
  // deepseek-v4-flash-0731「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 1000000,
  maxInputTokens: 1000000,
  maxOutputTokens: 393216,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'deepseek-v4-flash-0731',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'deepseek-v4-flash-0731',
      agentOnly: true,
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://platform.qianwenai.com/docs/models/deepseek-v4-flash-0731',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://platform.qianwenai.com/docs/models/deepseek-v4-flash-0731',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
