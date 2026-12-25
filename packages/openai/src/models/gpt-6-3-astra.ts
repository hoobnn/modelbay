import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'openai/gpt-6.3-astra',
  id: 'gpt-6.3-astra',
  title: 'gpt-6.3-astra',
  capabilities: ['text.chat'],
  features: ['vision', 'tools', 'structured'],
  // 上下文窗口与最大输出：https://developers.openai.com/api/docs/models/gpt-6.3-astra
  // 页面写「1,050,000 context window」「128,000 max output tokens」「Maximum input tokens: 922,000」，2026-12-12 核对原文。
  contextWindow: 1050000,
  maxOutputTokens: 128000,
  maxInputTokens: 922000,
  // https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra（2026-12-12）
  // 沿用 6.2 Astra 的采样设置，迁移指南要求移除 Ultrafast。
  limits: { temperature: false },
  optionsSchema: {
    type: 'object',
    properties: {
      reasoning_effort: {
        title: '思考强度',
        type: 'string',
        enum: ['low', 'medium', 'high', 'xhigh', 'max'],
      },
      reasoning_summary: {
        title: '推理摘要',
        type: 'string',
        description: '摘要样式由所选模型决定，推荐 auto。',
      },
      reasoning_context: { title: '推理上下文', type: 'string', enum: ['auto', 'current_turn'] },
      verbosity: { title: '回答详略', type: 'string', enum: ['low', 'medium', 'high'] },
      service_tier: {
        title: '服务档位',
        type: 'string',
        enum: ['auto', 'default', 'priority', 'fast'],
      },
      parallel_tool_calls: { title: '并行工具调用', type: 'boolean' },
      prompt_cache_key: { title: '缓存标识', type: 'string' },
      prompt_cache_options: {
        title: '缓存设置',
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['implicit', 'explicit'] },
          ttl: { type: 'string', enum: ['30m', '12h'] },
          prewarm: { type: 'boolean' },
        },
      },
      safety_identifier: { title: '安全标识', type: 'string', maxLength: 128 },
      store: { title: '保存响应', type: 'boolean', default: false },
      previous_response_id: { title: '前一响应 ID', type: 'string' },
      conversation: { title: '会话 ID', type: 'string' },
      truncation: { title: '上下文截断', type: 'string', enum: ['auto', 'disabled'] },
    },
  },
  // 默认选型依据（2026-12-25）：https://developers.openai.com/api/docs/guides/reasoning
  // 原文「Start with `gpt-6.3-astra` for most reasoning workloads.」
  default: true,
  channels: [{ channel: 'openai', id: 'gpt-6.3-astra' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://developers.openai.com/api/docs/models/gpt-6.3-astra',
      checkedAt: '2026-12-12',
    },
  },
  source: {
    url: 'https://developers.openai.com/api/docs/models/gpt-6.3-astra',
    checkedAt: '2026-12-12',
  },
} satisfies ModelDeclaration
