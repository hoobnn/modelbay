import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/kimi-k3.2-flash',
  id: 'kimi-k3.2-flash',
  title: 'Kimi K3.2 Flash',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  agentOnly: true,
  description: 'Agent Plan 套餐文本模型，仅供内置 Agent 使用',
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 「支持模型及 Harness」的 kimi-k3.2-flash 行写「上下文窗口：1049K」「最大输出：1024K」，输入含图片。
  // 2026-12-23 核对，套餐页未定义 K 的进制，按 1000 换算，未单独公布最大输入。
  contextWindow: 1049000,
  maxOutputTokens: 1024000,
  channels: [{ channel: 'ark-plan', id: 'kimi-k3.2-flash' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
      checkedAt: '2026-12-23',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-23',
  },
} satisfies ModelDeclaration
