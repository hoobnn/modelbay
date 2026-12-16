import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-2-1-pro-260915',
  id: 'doubao-seed-2-1-pro-260915',
  title: 'Doubao Seed 2.1 Pro（260915）',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // 上下文窗口与最大输出：https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-pro-260915」行，长度限制写「上下文窗口: 1024k」「最大回答: 256k」，2026-11-24 核对原文。
  // 方舟文档的 k 未定义进制，按 1000 换算（1024k 记 1024000）。
  contextWindow: 1024000,
  maxOutputTokens: 256000,
  // 最大输入：https://docs.volcengine.com/docs/ark/model-list?lang=zh
  // 「doubao-seed-2-1-pro-260915」行写「最大输入: 1024k」，2026-11-24 核对原文。
  // 方舟文档的 k 未定义进制，按 1000 换算。
  maxInputTokens: 1024000,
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
    checkedAt: '2026-11-24',
  },
} satisfies ModelDeclaration
