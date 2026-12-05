import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/qwen4-max',
  id: 'qwen4-max',
  title: 'qwen4-max',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/qwen4-max（2026-11-18 核对）：上下文长度 1,000,000；
  // 最大输出长度为 262,144（默认开启的思考模式），非思考模式下为 131,072。
  contextWindow: 1000000,
  maxOutputTokens: 262144,
  // 默认选型依据（2026-11-19）：https://help.aliyun.com/zh/model-studio/text-generation-model
  channels: [{ channel: 'bailian', id: 'qwen4-max', default: true }],
  aliases: { official: [], short: [] },
  // 官方原文（2026-12-05）：| 2026年11月25日 10:00 (UTC+8)（以实际变更时间为准） | qwen4-max-preview（Token Plan 中使用原模型 ID 的请求自动路由至 qwen4-max） | 模型升级通知 |
  lifecycle: {
    status: 'retired',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/model-depreciation',
      checkedAt: '2026-12-05',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/qwen4-max',
    checkedAt: '2026-11-18',
  },
} satisfies ModelDeclaration
