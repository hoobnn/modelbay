import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/minimax-m4',
  id: 'minimax-m4',
  title: 'MiniMax M4',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  agentOnly: true,
  description: 'Agent Plan 套餐文本模型，仅供内置 Agent 使用',
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 「支持模型及 Harness」的 minimax-m4 行写「上下文窗口：1049K」「最大输出：256K」。
  // 2026-12-15 核对，套餐页未定义 K 的进制，按 1000 换算，未单独公布最大输入。
  contextWindow: 1049000,
  maxOutputTokens: 256000,
  channels: [{ channel: 'ark-plan', id: 'minimax-m4' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/agent-plan-personal-feature-release?lang=zh',
      checkedAt: '2026-12-15',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-15',
  },
} satisfies ModelDeclaration
