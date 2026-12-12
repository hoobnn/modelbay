import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/qwen-audio-3.1-understanding',
  id: 'qwen-audio-3.1-understanding',
  title: 'qwen-audio-3.1-understanding',
  capabilities: ['audio.transcribe'],
  description: '按提示词转写多人对话，或理解语音、环境声与音乐。',
  // https://help.aliyun.com/zh/model-studio/qwen-audio-3-1-understanding（2026-12-12 核对）
  // 上下文长度、最大输入长度、最大输出长度均为 64K，未定义进制，按 1000 换算。
  contextWindow: 64000,
  maxInputTokens: 64000,
  maxOutputTokens: 64000,
  channels: [
    {
      channel: 'bailian',
      id: 'qwen-audio-3.1-understanding',
      endpoint: '/api/v1/services/aigc/multimodal-generation/generation',
      protocol: 'understanding',
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/qwen-audio-3-1-understanding',
      checkedAt: '2026-12-12',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/qwen-audio-understanding-http-api',
    checkedAt: '2026-12-12',
  },
} satisfies ModelDeclaration
