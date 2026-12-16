import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/DeepSeek-Flash',
  id: 'DeepSeek-Flash',
  title: 'DeepSeek V4.1 Flash',
  // https://platform.minimax.cn/docs/faq/models （2026-12-15）三方模型列表说明版本为 1214。
  version: 'DeepSeek-V4.1-Flash-1214',
  description: 'MiniMax 提供的第三方对话模型，支持图片输入，可关闭思考',
  capabilities: ['text.chat'],
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai （2026-12-16）
  // ChatCompletionReq 的 model 枚举和 tools 字段，同一接口支持 function 工具。
  features: ['vision', 'structured', 'tools'],
  // https://platform.minimax.cn/docs/guides/text-generation 的「支持模型」表列出上下文窗口 1,000,000。
  // https://platform.minimax.cn/docs/guides/text-models-matrix 列出最大输出 384K（2026-12-15 核对）。
  // 输出 K 沿用 https://platform.minimax.cn/docs/api-reference/text-chat-openai 的换算，
  // 2026-12-04 官方原文「262144（256K）」，2026-12-15 复核当日快照。
  contextWindow: 1000000,
  maxOutputTokens: 393216,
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
        properties: { type: { type: 'string', enum: ['enabled', 'adaptive', 'disabled'] } },
        required: ['type'],
      },
      reasoning_effort: {
        title: '思考强度',
        type: 'string',
        enum: ['low', 'medium', 'high', 'xhigh', 'max', 'none'],
        default: 'high',
      },
      temperature: {
        title: '温度',
        type: 'number',
        minimum: 0,
        maximum: 2,
        description: '仅关闭思考时生效',
      },
      top_p: {
        title: 'Top P',
        type: 'number',
        minimum: 0.95,
        maximum: 1,
        description: '仅思考时生效',
      },
    },
    additionalProperties: true,
  },
  channels: [
    {
      channel: 'minimax',
      id: 'DeepSeek-Flash',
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
