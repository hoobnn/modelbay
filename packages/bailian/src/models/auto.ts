import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/auto',
  id: 'auto',
  title: 'auto',
  capabilities: ['text.chat'],
  description: '由套餐自动选择模型，不支持指定工具选择策略和思考预算。',
  channels: [
    {
      channel: 'bailian-plan',
      id: 'auto',
      agentOnly: true,
      omitOptions: ['tool_choice', 'thinking_budget', 'thinking.budget_tokens'],
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'auto',
      agentOnly: true,
      omitOptions: ['tool_choice', 'thinking_budget', 'thinking.budget_tokens'],
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-personal-overview',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-personal-overview',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
