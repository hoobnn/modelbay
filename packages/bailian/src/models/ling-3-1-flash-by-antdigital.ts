import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/ling-3.1-flash',
  id: 'antdigital/Ling-3.1-flash',
  title: 'antdigital/Ling-3.1-flash',
  capabilities: ['text.chat'],
  features: ['tools'],
  // https://help.aliyun.com/zh/model-studio/ling-3-1-flash-by-antdigital（2026-12-12 核对）
  // 「上下文限制」上下文长度 1048576、最大输入长度 1048576、最大输出长度 262144。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 262144,
  channels: [{ channel: 'bailian', id: 'antdigital/Ling-3.1-flash' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/ling-3-1-flash-by-antdigital',
      checkedAt: '2026-12-12',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/ling-3-1-flash-by-antdigital',
    checkedAt: '2026-12-12',
  },
} satisfies ModelDeclaration
