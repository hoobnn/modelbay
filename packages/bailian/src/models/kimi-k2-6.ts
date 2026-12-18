import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/kimi-k2.6',
  id: 'kimi-k2.6',
  title: 'kimi-k2.6',
  capabilities: ['text.chat'],
  features: ['tools', 'vision'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/kimi-k2-6 （2026-12-18 核对）
  // kimi-k2.6「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 262144,
  maxInputTokens: 229376,
  maxOutputTokens: 16384,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'kimi-k2.6',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'kimi-k2.6',
      agentOnly: true,
      teamOnly: true,
      source: qwenTeamSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kimi-k2-6',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kimi-k2-6',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
