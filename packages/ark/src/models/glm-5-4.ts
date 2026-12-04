import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/glm-5.4',
  id: 'glm-5.4',
  title: 'glm-5.4',
  capabilities: ['text.chat'],
  // 按量与套餐目录均列出 1024K 上下文、128K 最大输出（2026-12-04 核对，按 K = 1000 换算）。
  contextWindow: 1024000,
  maxOutputTokens: 128000,
  channels: [
    {
      channel: 'ark-plan',
      id: 'glm-5.4',
      agentOnly: true,
      description: 'Agent Plan 套餐文本模型，仅用于内置 Agent；可用性取决于套餐档位',
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-04',
      },
    },
    {
      channel: 'ark',
      id: 'glm-5-4-261123',
      features: ['tools', 'vision', 'structured'],
      maxInputTokens: 1024000,
      source: {
        url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
        checkedAt: '2026-12-04',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
      checkedAt: '2026-12-04',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-04',
  },
} satisfies ModelDeclaration
