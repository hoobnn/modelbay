import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/MiniMax-M4',
  id: 'MiniMax-M4',
  title: 'MiniMax M4',
  capabilities: ['text.chat'],
  features: ['vision', 'structured'],
  // 模型调用指南的「支持模型」表列出 1,000,000 token 上下文，2026-12-04 核对。
  contextWindow: 1000000,
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai 的 max_completion_tokens
  // 给出 262144 上限，2026-12-04 核对。
  maxOutputTokens: 262144,
  channels: [
    {
      channel: 'minimax',
      id: 'MiniMax-M4',
      source: {
        url: 'https://platform.minimax.cn/docs/api-reference/text-chat-openai',
        checkedAt: '2026-12-04',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://platform.minimax.cn/docs/faq/models', checkedAt: '2026-12-04' },
  },
  source: {
    url: 'https://platform.minimax.cn/docs/guides/text-generation',
    checkedAt: '2026-12-04',
  },
} satisfies ModelDeclaration
