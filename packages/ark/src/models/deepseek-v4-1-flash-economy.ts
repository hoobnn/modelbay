import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/deepseek-v4.1-flash-economy',
  id: 'deepseek-v4.1-flash-economy',
  title: 'deepseek-v4.1-flash-economy',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 2026-12-16 核对套餐「上下文窗口：1024K」「最大输出：384K」，未单列最大输入，未定义 K，按 1000 换算。
  contextWindow: 1024000,
  maxOutputTokens: 384000,
  channels: [
    {
      channel: 'ark',
      id: 'deepseek-v4-1-flash-economy-261017',
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-16 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 384K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 的「131072（128K）」表明按量渠道按 K = 1024 换算。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 393216,
    },
    {
      channel: 'ark-plan',
      id: 'deepseek-v4.1-flash-economy',
      agentOnly: true,
      description: 'Agent Plan 滚动版，已更新至 1214 版本，仅供内置 Agent 使用',
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-25',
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
    checkedAt: '2026-12-16',
  },
} satisfies ModelDeclaration
