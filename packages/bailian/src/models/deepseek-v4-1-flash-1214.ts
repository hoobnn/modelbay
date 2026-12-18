import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/deepseek-v4.1-flash-1214',
  id: 'deepseek-v4.1-flash-1214',
  title: 'DeepSeek V4.1 Flash 1214',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash （2026-12-15 核对）
  // 快照 1214 的「上下文限制」列出上下文长度 1000000、最大输入长度 1000000、最大输出长度 393216。
  // 官方要求调用快照时指定完整 ID，不能通过别名解析回滚动版本。
  contextWindow: 1000000,
  maxInputTokens: 1000000,
  maxOutputTokens: 393216,
  channels: [
    { channel: 'bailian', id: 'deepseek-v4.1-flash-1214' },
    {
      channel: 'bailian-plan',
      id: 'deepseek-v4.1-flash-1214',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'deepseek-v4.1-flash-1214',
      agentOnly: true,
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash',
      checkedAt: '2026-12-15',
    },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash',
    checkedAt: '2026-12-15',
  },
} satisfies ModelDeclaration
