import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/glm-5.1',
  id: 'glm-5.1',
  title: 'glm-5.1',
  capabilities: ['text.chat'],
  features: ['tools', 'structured'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-1 （2026-12-18 核对）
  // glm-5.1「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 202745,
  maxInputTokens: 202745,
  maxOutputTokens: 131072,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'glm-5.1',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'glm-5.1',
      agentOnly: true,
      teamOnly: true,
      source: qwenTeamSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-1',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-1',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
