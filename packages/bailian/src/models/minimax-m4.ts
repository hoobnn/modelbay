import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/minimax-m4',
  id: 'MiniMax/MiniMax-M4',
  title: 'MiniMax/MiniMax-M4',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/minimax-m4（2026-12-12 核对）
  // 「上下文限制」上下文长度 1048576、最大输入长度 1048576、未列最大输出长度。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  channels: [{ channel: 'bailian', id: 'MiniMax/MiniMax-M4' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/minimax-m4', checkedAt: '2026-12-12' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/minimax-m4', checkedAt: '2026-12-12' },
} satisfies ModelDeclaration
