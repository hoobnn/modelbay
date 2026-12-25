import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'doubao/bigmodel',
  id: 'bigmodel',
  title: '录音文件识别极速版',
  description: '一次请求直接返回结果；单个文件不超过 2 小时',
  capabilities: ['audio.transcribe'],
  limits: {
    media: {
      audio: {
        // 极速版只支持 WAV / MP3 / OGG OPUS，不超过 100MB（2026-12-25 核对）。
        // 官方另限 2 小时；不写 maxDuration，否则读不出时长的音频会被提前拒绝。
        // https://docs.volcengine.com/docs/6561/1631584
        mime: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg'],
        maxMB: 100,
        minBytes: 1,
      },
    },
  },
  default: true,
  channels: [{ channel: 'doubao-speech', id: 'bigmodel' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://docs.volcengine.com/docs/6561/1354869', checkedAt: '2026-11-05' },
  },
  source: { url: 'https://docs.volcengine.com/docs/6561/1631584', checkedAt: '2026-12-25' },
} satisfies ModelDeclaration
