import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-2-1-turbo-260628',
  id: 'doubao-seed-2-1-turbo-260628',
  title: 'Doubao Seed 2.1 Turbo',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // 上下文窗口与最大输出：https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-turbo-260628」行，长度限制写「上下文窗口: 256k」「最大回答: 256k」，2026-11-24 核对原文。
  // 方舟文档的 k 未定义进制，按 1000 换算（1024k 记 1024000）。
  contextWindow: 256000,
  maxOutputTokens: 256000,
  // 最大输入：https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-turbo-260628」行写「最大输入: 256k」，2026-11-24 核对原文。
  // 方舟文档的 k 未定义进制，按 1000 换算。
  maxInputTokens: 256000,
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
    checkedAt: '2026-11-24',
  },
} satisfies ModelDeclaration
