import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-2-1-turbo-260628',
  id: 'doubao-seed-2-1-turbo-260628',
  title: 'Doubao Seed 2.1 Turbo',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-turbo-260628」行写「上下文窗口: 256K」「最大输入: 256K」「最大输出: 256K」。
  // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
  // max_completion_tokens / max_tokens 写「262144（256K）」「131072（128K）」，据此按 K = 1024 换算（2026-12-25 核对）。
  contextWindow: 262144,
  maxInputTokens: 262144,
  maxOutputTokens: 262144,
  optionsSchema: responsesOptions,
  channels: [{ channel: 'ark', id: 'doubao-seed-2-1-turbo-260628' }],
  aliases: { official: [], short: [] },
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
