import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/glm-5.3',
  id: 'glm-5.3',
  title: 'glm-5.3',
  capabilities: ['text.chat'],
  description: 'Agent Plan 将于 2027-01-05 下线，建议迁移至 ark-plan:glm-5.4',
  features: ['tools', 'structured'],
  // 上下文窗口与最大输出：https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 「支持模型及 Harness」表，长度限制写「上下文窗口：1024k」「最大输出：128k」，2026-11-07 核对原文。
  // 方舟文档的 k 未定义进制，按 1000 换算（1024k 记 1024000）。
  contextWindow: 1024000,
  maxOutputTokens: 128000,
  agentOnly: true,
  channels: [{ channel: 'ark-plan', id: 'glm-5.3' }],
  aliases: { official: [], short: [] },
  // 官方原文（2026-12-23）：glm-5.3「模型服务下线：2027-01-05 14:00:00（UTC+8）」，建议迁移至 glm-5.4。
  lifecycle: {
    status: 'sunsetting',
    sunsetOn: '2027-01-05',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/agent-plan-personal-model-deprecation-announcement?lang=zh',
      checkedAt: '2026-12-23',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-11-07',
  },
} satisfies ModelDeclaration
