import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/kimi-k2.5',
  id: 'kimi-k2.5',
  title: 'kimi-k2.5',
  capabilities: ['text.chat'],
  features: ['tools', 'vision'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/kimi-k2-5 （2026-12-18 核对）
  // kimi-k2.5「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 262144,
  maxInputTokens: 229376,
  maxOutputTokens: 16384,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'kimi-k2.5',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'kimi-k2.5',
      agentOnly: true,
      teamOnly: true,
      source: qwenTeamSource,
    },
  ],
  aliases: { official: [], short: [] },
  // 公告将订阅支持的型号一并列入全地域下线范围。
  lifecycle: {
    status: 'sunsetting',
    sunsetOn: '2027-03-01',
    source: { url: 'https://www.aliyun.com/notice/118917', checkedAt: '2026-12-18' },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/kimi-k2-5',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
