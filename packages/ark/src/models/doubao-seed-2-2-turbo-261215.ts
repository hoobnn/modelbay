import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-2-2-turbo-261215',
  id: 'doubao-seed-2-2-turbo-261215',
  title: 'Doubao Seed 2.2 Turbo',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-2-turbo-261215」行列出「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 256K」。
  // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
  // max_tokens 默认值写「262144（256K）」，据此按 K = 1024 换算目录上限（2026-12-16 核对）。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 262144,
  // Chat API 与 Responses API 均固定 temperature 和 top_p，手动指定会被忽略。
  // https://docs.volcengine.com/docs/ark/create-model-responses-api?lang=zh （2026-12-16）
  limits: { temperature: false, topP: false },
  optionsSchema: responsesOptions,
  channels: [{ channel: 'ark', id: 'doubao-seed-2-2-turbo-261215' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-12-16',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-16',
  },
} satisfies ModelDeclaration
