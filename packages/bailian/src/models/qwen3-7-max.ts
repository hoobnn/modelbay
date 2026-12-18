import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen3.7-max',
  id: 'qwen3.7-max',
  title: 'qwen3.7-max',
  capabilities: ['text.chat'],
  features: ['tools'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-7-max （2026-12-18 核对）
  // qwen3.7-max「上下文限制」表的上下文、最大输入和最大输出。思考模式最大输入 983616。
  contextWindow: 1000000,
  maxInputTokens: 991808,
  maxOutputTokens: 131072,
  channels: [
    { channel: 'bailian-plan', id: 'qwen3.7-max', agentOnly: true, source: bailianPersonalSource },
    { channel: 'qwen-plan', id: 'qwen3.7-max', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-7-max',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/qwen3-7-max',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
