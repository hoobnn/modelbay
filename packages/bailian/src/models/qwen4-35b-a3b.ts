import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen4-35b-a3b',
  id: 'qwen4-35b-a3b',
  title: 'qwen4-35b-a3b',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // https://help.aliyun.com/zh/model-studio/qwen4-35b-a3b（2026-12-12 核对）
  // 「上下文限制」上下文长度 1,000,000，思考模式最大输入 983K、输出 256K，非思考模式为 991K、128K。未定义进制，K 按 1000 换算。
  contextWindow: 1000000,
  maxInputTokens: 983000,
  maxOutputTokens: 256000,
  channels: [
    { channel: 'bailian', id: 'qwen4-35b-a3b' },
    {
      channel: 'bailian-plan',
      id: 'qwen4-35b-a3b',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    { channel: 'qwen-plan', id: 'qwen4-35b-a3b', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/qwen4-35b-a3b',
      checkedAt: '2026-12-12',
    },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/qwen4-35b-a3b', checkedAt: '2026-12-12' },
} satisfies ModelDeclaration
