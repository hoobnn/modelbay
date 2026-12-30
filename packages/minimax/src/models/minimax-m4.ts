import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/MiniMax-M4',
  id: 'MiniMax-M4',
  title: 'MiniMax M4',
  capabilities: ['text.chat'],
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai （2026-12-16）
  // ChatCompletionReq 的 model 枚举和 tools 字段，同一接口支持 function 工具。
  features: ['vision', 'structured', 'tools'],
  // https://platform.minimax.cn/docs/api-reference/text-openai-api （2026-12-15）
  // Chat Completions 的 messages 含历史最多 200 张图，单张最大 10 MB。
  limits: {
    temperature: false,
    // https://platform.minimax.cn/docs/api-reference/text-chat-openai （2026-12-30）
    // tool_choice 的 required 和 response_format 的 json_object 仅 MiniMax-M4 支持。
    chat: { requiredToolChoice: true, jsonObject: true },
    references: { max: 200 },
    media: {
      image: { mime: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], maxMB: 10 },
    },
  },
  // https://platform.minimax.cn/docs/guides/text-models-matrix （2026-12-30）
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
      parallel_tool_calls: {
        title: '并行工具调用',
        description: '仅在传入函数工具时有意义；false 时单轮最多调用一个工具',
        type: 'boolean',
        default: true,
      },
    },
    additionalProperties: true,
  },
  // 模型调用指南的「支持模型」表列出 1,000,000 token 上下文，2026-12-04 核对。
  contextWindow: 1000000,
  // https://platform.minimax.cn/docs/api-reference/text-chat-openai 的 max_completion_tokens
  // 给出 262144 上限，2026-12-04 核对。
  maxOutputTokens: 262144,
  channels: [
    {
      channel: 'minimax',
      id: 'MiniMax-M4',
      source: {
        url: 'https://platform.minimax.cn/docs/api-reference/text-chat-openai',
        checkedAt: '2026-12-30',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://platform.minimax.cn/docs/faq/models', checkedAt: '2026-12-15' },
  },
  source: {
    url: 'https://platform.minimax.cn/docs/guides/text-generation',
    checkedAt: '2026-12-15',
  },
} satisfies ModelDeclaration
