import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/deepseek-v4-flash',
  id: 'deepseek-v4-flash',
  title: 'deepseek-v4-flash',
  capabilities: ['text.chat'],
  features: ['tools', 'structured'],
  // 上下文窗口与最大输出：按量渠道见 https://docs.volcengine.com/docs/ark/model-list?lang=zh「deepseek-v4-flash-ga-260731」行，
  // 写「上下文窗口: 1024k」「最大回答(默认 4k): 384k」，2026-11-24 核对原文；套餐渠道见
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview「支持模型及 Harness」表，
  // 写「上下文窗口：1024k」「最大输出：384k」，2026-11-24 核对原文。
  // 套餐页未定义 K，按 1000 换算（1024K 记 1024000）；按量渠道的换算见下方。
  contextWindow: 1024000,
  maxOutputTokens: 384000,
  // 套餐页未单列最大输入，沿用按量列表页的 1024K，按 1000 换算。
  maxInputTokens: 1024000,
  channels: [
    {
      channel: 'ark',
      id: 'deepseek-v4-flash-ga-260731',
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-25 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 384K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按量渠道按 K = 1024 换算。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 393216,
    },
    {
      channel: 'ark-plan',
      id: 'deepseek-v4-flash',
      agentOnly: true,
      description: 'Agent Plan 将于 2027-01-06 下线，建议迁移至 ark-plan:deepseek-v4.1-flash',
      // 官方原文（2026-12-23）：「模型服务下线：2027-01-06 14:00:00（UTC+8）」。公告只管套餐，按量渠道继续供应。
      sunsetOn: '2027-01-06',
      source: {
        url: 'https://docs.volcengine.com/docs/ark/agent-plan-personal-model-deprecation-announcement?lang=zh',
        checkedAt: '2026-12-23',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-11-11',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
