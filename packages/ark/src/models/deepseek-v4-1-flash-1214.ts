import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/deepseek-v4.1-flash-1214',
  id: 'deepseek-v4.1-flash-1214',
  title: 'DeepSeek V4.1 Flash 1214',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  agentOnly: true,
  description: 'Agent Plan 个人版 Medium、Large 和 Max 套餐支持，仅供内置 Agent 使用',
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 「支持模型及 Harness」的 deepseek-v4.1-flash-1214 行写「上下文窗口：1049K」「最大输出：384K」。
  // 2026-12-15 核对，套餐页未定义 K 的进制，按 1000 换算，未单独公布最大输入。
  contextWindow: 1049000,
  maxOutputTokens: 384000,
  channels: [{ channel: 'ark-plan', id: 'deepseek-v4.1-flash-1214' }],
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
