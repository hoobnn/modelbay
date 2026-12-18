import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/MiniMax-M2.5',
  id: 'MiniMax-M2.5',
  title: 'MiniMax-M2.5',
  capabilities: ['text.chat'],
  features: ['tools'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/minimax-m2-5 （2026-12-18 核对）
  // MiniMax-M2.5「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 204800,
  maxInputTokens: 196608,
  maxOutputTokens: 32768,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'MiniMax-M2.5',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    {
      channel: 'qwen-plan',
      id: 'MiniMax-M2.5',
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
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/minimax-m2-5',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
