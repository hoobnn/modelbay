import type { ModelDeclaration } from '@modelbay/core'

// 默认维度：https://developers.openai.com/api/docs/guides/embeddings
// 参数：https://developers.openai.com/api/reference/resources/embeddings/methods/create
// 单条输入最多 8192 token，一次请求合计最多 300000 token，由平台检查。
export default {
  canonicalId: 'openai/text-embedding-3-large',
  id: 'text-embedding-3-large',
  title: 'text-embedding-3-large',
  description: '检索质量更高的文本向量化，默认 3072 维。',
  capabilities: ['text.embed'],
  limits: { embedInputs: { max: 2048 } },
  optionsSchema: {
    type: 'object',
    properties: {
      dimensions: { title: '向量维度', type: 'integer', minimum: 1, maximum: 3072, default: 3072 },
      user: { title: '终端用户标识', type: 'string' },
    },
  },
  channels: [{ channel: 'openai', id: 'text-embedding-3-large' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://developers.openai.com/api/docs/models/text-embedding-3-large',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://developers.openai.com/api/docs/models/text-embedding-3-large',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
