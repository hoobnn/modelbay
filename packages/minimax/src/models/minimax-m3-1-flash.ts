import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/MiniMax-M3.1-Flash',
  id: 'MiniMax-M3.1-Flash',
  title: 'MiniMax M3.1 Flash',
  capabilities: ['text.chat'],
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai （2026-12-16）
  // ChatCompletionReq 的 model 枚举和 tools 字段，同一接口支持 function 工具。
  features: ['vision', 'structured', 'tools'],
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
  // 上下文窗口：https://platform.minimaxi.com/docs/guides/text-generation
  // 模型表「MiniMax-M3.1-Flash」行，上下文窗口写 1,000,000，2026-11-07 核对原文。
  // 最大输出：https://platform.minimaxi.com/docs/api-reference/text-chat
  // max_completion_tokens 参数说明写「MiniMax-M3.1-Flash 和 MiniMax-M3 推荐值为 131072（128K），上限为 524288（512K）」，
  // 取上限 524288，2026-11-07 核对原文。
  contextWindow: 1000000,
  maxOutputTokens: 524288,
  // 默认选型依据（2026-11-19）：https://platform.minimax.cn/docs/guides/text-generation
  default: true,
  channels: [{ channel: 'minimax', id: 'MiniMax-M3.1-Flash' }],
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
