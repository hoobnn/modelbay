import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/qwen-audio-3.0-asr-flash',
  id: 'qwen-audio-3.0-asr-flash',
  title: 'qwen-audio-3.0-asr-flash',
  capabilities: ['audio.transcribe'],
  limits: { media: { audio: { maxDuration: 300 } } },
  optionsSchema: {
    type: 'object',
    properties: {
      format: { title: '音频格式', type: 'string' },
      sample_rate: { title: '采样率', type: 'integer' },
      language_hints: { title: '语言提示', type: 'array', items: { type: 'string' }, maxItems: 4 },
    },
  },
  channels: [
    {
      channel: 'bailian-plan',
      id: 'qwen-audio-3.0-asr-flash',
      agentOnly: true,
      default: true,
      endpoint: '/api/v1/services/aigc/multimodal-generation/generation',
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'qwen-audio-3.0-asr-flash',
      agentOnly: true,
      default: true,
      endpoint: '/api/v1/services/aigc/multimodal-generation/generation',
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-speech-recognition',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-speech-recognition',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
