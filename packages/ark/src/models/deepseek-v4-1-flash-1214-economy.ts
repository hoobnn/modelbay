import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/deepseek-v4.1-flash-1214-economy',
  id: 'deepseek-v4-1-flash-economy-261214',
  title: 'DeepSeek V4.1 Flash 1214 Economy',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「deepseek-v4-1-flash-economy-261214」行列出「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 384K」。
  // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
  // max_tokens 默认值写「131072（128K）」，据此按 K = 1024 换算目录上限（2026-12-18 核对）。
  contextWindow: 1048576,
  maxInputTokens: 1048576,
  maxOutputTokens: 393216,
  optionsSchema: responsesOptions,
  channels: [
    {
      channel: 'ark',
      id: 'deepseek-v4-1-flash-economy-261214',
      legacyIds: ['deepseek-v4-1-flash-1214-economy-261214'],
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
