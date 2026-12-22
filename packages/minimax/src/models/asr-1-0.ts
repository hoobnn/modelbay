import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/asr-1.0',
  id: 'asr-1.0',
  title: 'asr-1.0',
  description: '同步语音识别：单段 500 秒内，返回带说话人和时间戳的分段，支持混合语言。',
  capabilities: ['audio.transcribe'],
  limits: {
    media: {
      audio: {
        mime: [
          'audio/wav',
          'audio/x-wav',
          'audio/aiff',
          'audio/flac',
          'audio/mp4',
          'audio/x-m4a',
          'audio/mpeg',
          'audio/mp3',
          'audio/aac',
          'audio/opus',
          'audio/ogg',
        ],
        maxDuration: 500,
        maxMB: 50,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      timestamp_level: { title: '时间戳粒度', type: 'string', enum: ['sentence', 'word'] },
    },
  },
  default: true,
  channels: [{ channel: 'minimax', id: 'asr-1.0' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://platform.minimax.cn/docs/api-reference/speech-to-text',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://platform.minimax.cn/docs/api-reference/speech-to-text',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
