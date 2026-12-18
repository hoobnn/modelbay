import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/deepseek-v4-pro-0813',
  id: 'deepseek-v4-pro-0813',
  title: 'deepseek-v4-pro-0813',
  capabilities: ['text.chat'],
  features: ['tools', 'structured'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/deepseek-v4-pro （2026-12-18 核对）
  // deepseek-v4-pro-0813「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 1000000,
  maxInputTokens: 1000000,
  maxOutputTokens: 393216,
  channels: [
    {
      channel: 'bailian',
      id: 'deepseek-v4-pro-0813',
      source: {
        url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/deepseek-v4-pro',
        checkedAt: '2026-12-18',
      },
    },
    {
      channel: 'bailian-plan',
      id: 'deepseek-v4-pro-0813',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'deepseek-v4-pro-0813',
      agentOnly: true,
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/deepseek-v4-pro',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/deepseek-v4-pro',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
