import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/qwen3.8-max',
  id: 'qwen3.8-max',
  title: 'qwen3.8-max',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // 上下文窗口与最大输出：https://help.aliyun.com/zh/model-studio/qwen3-8-max
  // 「上下文限制」表，上下文长度 1000000、最大输出长度 131072（思考模式下同为 131072），2026-11-07 核对原文。
  // 官方直接给出上下文长度，不用最大输入加最大输出换算。
  contextWindow: 1000000,
  maxOutputTokens: 131072,
  channels: [
    { channel: 'bailian', id: 'qwen3.8-max' },
    {
      channel: 'bailian-plan',
      id: 'qwen3.8-max',
      default: true,
      // Token Plan 套餐文本模型只给 AI 编程 / 智能体工具交互式使用
      agentOnly: true,
      source: {
        url: 'https://help.aliyun.com/zh/model-studio/token-plan-personal-overview',
        checkedAt: '2026-11-11',
      },
    },
  ],
  aliases: { official: [], short: ['max'] },
  // 官方原文（2026-12-05）：| 2026年8月5日 | qwen3.8-max-preview（原模型 ID 的请求自动路由至 qwen3.8-max） | 模型升级通知 |
  lifecycle: {
    status: 'retired',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/model-depreciation',
      checkedAt: '2026-12-05',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/text-generation-model',
    checkedAt: '2026-11-11',
  },
} satisfies ModelDeclaration
