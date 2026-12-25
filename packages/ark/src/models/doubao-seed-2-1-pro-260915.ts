import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-2-1-pro-260915',
  id: 'doubao-seed-2-1-pro-260915',
  title: 'Doubao Seed 2.1 Pro（260915）',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-pro-260915」行写「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 256K」。
  // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
  // max_completion_tokens / max_tokens 写「262144（256K）」「131072（128K）」，据此按 K = 1024 换算（2026-12-25 核对）。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 262144,
  default: true,
  optionsSchema: responsesOptions,
  channels: [{ channel: 'ark', id: 'doubao-seed-2-1-pro-260915' }],
  aliases: { official: [], short: ['pro'] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-11-05',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
