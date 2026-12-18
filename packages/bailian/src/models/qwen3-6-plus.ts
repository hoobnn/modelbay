import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen3.6-plus',
  id: 'qwen3.6-plus',
  title: 'qwen3.6-plus',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-6-plus （2026-12-18 核对）
  // qwen3.6-plus「上下文限制」表的上下文、最大输入和最大输出。思考模式最大输入 983616。
  contextWindow: 1000000,
  maxInputTokens: 991808,
  maxOutputTokens: 65536,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'qwen3.6-plus',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'qwen3.6-plus',
      agentOnly: true,
      teamOnly: true,
      source: qwenTeamSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-6-plus',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-6-plus',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
