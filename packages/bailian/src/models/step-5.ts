import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/step-5',
  id: 'stepfun/step-5',
  title: 'stepfun/step-5',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/step-5（2026-12-12 核对）
  // 「上下文限制」上下文长度 1048576、最大输入长度 1048576、最大输出长度 65536。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 65536,
  channels: [{ channel: 'bailian', id: 'stepfun/step-5' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/step-5', checkedAt: '2026-12-12' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/step-5', checkedAt: '2026-12-12' },
} satisfies ModelDeclaration
