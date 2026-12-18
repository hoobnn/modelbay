import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen-audio-3.0-realtime-plus',
  id: 'qwen-audio-3.0-realtime-plus',
  title: 'qwen-audio-3.0-realtime-plus',
  capabilities: [],
  session: 'realtime-voice',
  description: 'Token Plan 实时语音对话，使用独立 WebSocket 会话。',
  optionsSchema: {
    type: 'object',
    properties: {
      voice: { title: '音色', type: 'string', default: 'longanqian' },
      instructions: { title: '语音助手指令', type: 'string' },
      turn_detection: {
        title: '轮次检测',
        type: 'object',
        default: { type: 'server_vad', threshold: 0.5, silence_duration_ms: 600 },
      },
    },
  },
  channels: [
    {
      channel: 'bailian-plan',
      id: 'qwen-audio-3.0-realtime-plus',
      agentOnly: true,
      endpoint: '/api-ws/v1/realtime',
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'qwen-audio-3.0-realtime-plus',
      agentOnly: true,
      endpoint: '/api-ws/v1/realtime',
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-realtime-voice',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-realtime-voice',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
