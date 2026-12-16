import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/MiniMax-M4-Highspeed',
  id: 'MiniMax-M4-Highspeed',
  title: 'MiniMax M4 Highspeed',
  description: 'M4 高速版，仅向按量付费用户开放，思考默认开启且不可关闭',
  capabilities: ['text.chat'],
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai （2026-12-16）
  // ChatCompletionReq 的 model 枚举和 tools 字段，同一接口支持 function 工具。
  features: ['vision', 'structured', 'tools'],
  // https://platform.minimax.cn/docs/guides/text-generation 的「支持模型」表列出上下文窗口 1,000,000。
  // https://platform.minimax.cn/docs/guides/text-models-matrix 列出最大输出 256K（2026-12-15 核对）。
  // 输出 K 沿用 https://platform.minimax.cn/docs/api-reference/text-chat-openai 的换算，
  // 2026-12-04 官方原文「262144（256K）」，2026-12-15 复核当日快照。
  contextWindow: 1000000,
  maxOutputTokens: 262144,
  // https://platform.minimax.cn/docs/api-reference/text-openai-api （2026-12-15）
  // Chat Completions 的 messages 含历史最多 200 张图，单张最大 10 MB。
  limits: {
    temperature: false,
    references: { max: 200 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], maxMB: 10 },
    },
  },
  // https://platform.minimax.cn/docs/guides/text-models-matrix （2026-12-15）
  optionsSchema: {
    type: 'object',
    properties: {
      thinking: {
        title: '思考模式',
        type: 'object',
        properties: { type: { type: 'string', enum: ['adaptive'] } },
        required: ['type'],
      },
      reasoning_effort: {
        title: '思考强度',
        type: 'string',
        enum: ['low', 'medium', 'high', 'xhigh', 'max'],
        default: 'max',
      },
    },
    additionalProperties: true,
  },
  channels: [
    {
      channel: 'minimax',
      id: 'MiniMax-M4-Highspeed',
      source: {
        url: 'https://platform.minimax.cn/docs/api-reference/text-chat-openai',
        checkedAt: '2026-12-15',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://platform.minimax.cn/docs/faq/models', checkedAt: '2026-12-15' },
  },
  source: {
    url: 'https://platform.minimax.cn/docs/guides/text-models-matrix',
    checkedAt: '2026-12-15',
  },
} satisfies ModelDeclaration
