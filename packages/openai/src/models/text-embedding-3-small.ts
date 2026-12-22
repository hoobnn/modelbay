import type { ModelDeclaration } from '@modelbay/core'

// 默认维度：https://developers.openai.com/api/docs/guides/embeddings
// 参数：https://developers.openai.com/api/reference/resources/embeddings/methods/create
// 单条输入最多 8192 token，一次请求合计最多 300000 token，由平台检查。
export default {
  canonicalId: 'openai/text-embedding-3-small',
  id: 'text-embedding-3-small',
  title: 'text-embedding-3-small',
  description: '通用文本向量化，默认 1536 维。',
  capabilities: ['text.embed'],
  limits: { embedInputs: { max: 2048 } },
  optionsSchema: {
    type: 'object',
    properties: {
      dimensions: { title: '向量维度', type: 'integer', minimum: 1, maximum: 1536, default: 1536 },
      user: { title: '终端用户标识', type: 'string' },
    },
  },
  // 官方建议通用场景用 small
  default: true,
  channels: [{ channel: 'openai', id: 'text-embedding-3-small' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://developers.openai.com/api/docs/models/text-embedding-3-small',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://developers.openai.com/api/docs/models/text-embedding-3-small',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
