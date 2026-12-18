import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/glm-5.2',
  id: 'glm-5.2',
  title: 'glm-5.2',
  capabilities: ['text.chat'],
  features: ['tools', 'structured'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-2 （2026-12-18 核对）
  // glm-5.2「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 131072,
  channels: [
    { channel: 'bailian-plan', id: 'glm-5.2', agentOnly: true, source: bailianPersonalSource },
    { channel: 'qwen-plan', id: 'glm-5.2', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-2',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/glm-5-2',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
