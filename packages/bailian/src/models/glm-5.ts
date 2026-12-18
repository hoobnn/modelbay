import type { ModelDeclaration } from '@modelbay/core'
import { bailianTeamSource, qwenTeamSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/glm-5',
  id: 'glm-5',
  title: 'glm-5',
  capabilities: ['text.chat'],
  features: ['tools'],
  // https://docs.bailian.console.aliyun.com/zh/model-studio/glm-9 （2026-12-18 核对）
  // glm-5「上下文限制」表的上下文、最大输入和最大输出。
  contextWindow: 202752,
  maxInputTokens: 169984,
  maxOutputTokens: 16384,
  channels: [
    {
      channel: 'bailian-plan',
      id: 'glm-5',
      agentOnly: true,
      teamOnly: true,
      source: bailianTeamSource,
    },
    { channel: 'qwen-plan', id: 'glm-5', agentOnly: true, teamOnly: true, source: qwenTeamSource },
  ],
  aliases: { official: [], short: [] },
  // 公告将订阅支持的型号一并列入全地域下线范围。
  lifecycle: {
    status: 'sunsetting',
    sunsetOn: '2027-03-01',
    source: { url: 'https://www.aliyun.com/notice/118917', checkedAt: '2026-12-18' },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/glm-9',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
