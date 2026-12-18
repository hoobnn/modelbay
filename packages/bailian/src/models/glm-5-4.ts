import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/glm-5.4',
  id: 'glm-5.4',
  title: 'glm-5.4',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/glm-5-4（2026-12-12 核对）
  // 「上下文限制」上下文长度 1048576、最大输入长度 1048576、最大输出长度 131072。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 131072,
  channels: [
    { channel: 'bailian', id: 'glm-5.4' },
    { channel: 'bailian-plan', id: 'glm-5.4', agentOnly: true, source: bailianPersonalSource },
    { channel: 'qwen-plan', id: 'glm-5.4', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/glm-5-4', checkedAt: '2026-12-12' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/glm-5-4', checkedAt: '2026-12-12' },
} satisfies ModelDeclaration
