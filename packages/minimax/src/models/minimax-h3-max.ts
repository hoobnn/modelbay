import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'minimax/MiniMax-H3-Max',
  id: 'MiniMax-H3-Max',
  title: 'MiniMax-H3-Max',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 7000,
    aspectRatios: ['auto', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    resolutions: ['480P', '768P'],
    defaultResolution: '768P',
    duration: { min: 5, max: 15 },
    seed: false,
    // 创建接口的 role 说明（2026-12-25）：MiniMax-H3-Max 的 last_frame 需与 first_frame 成对传入。
    videoModes: ['text', 'image', 'frames', 'reference'],
    references: { max: 9 },
    referenceMedia: { video: 3, audio: 3, audioOnly: true },
    media: {
      image: {
        mime: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
        maxMB: 30,
        minEdge: 256,
        maxEdge: 5760,
        minRatio: 0.4,
        maxRatio: 2.5,
      },
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        maxMB: 50,
        minEdge: 256,
        maxEdge: 5760,
        minRatio: 0.4,
        maxRatio: 2.5,
        minDuration: 2,
        maxDuration: 15,
        totalDurationMax: 15,
        videoCodecs: ['h264', 'hevc'],
        minFrameRate: 23.976,
        maxFrameRate: 60,
        audioCodecs: ['aac', 'mp3'],
      },
      audio: {
        mime: ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3'],
        maxMB: 15,
        minDuration: 2,
        maxDuration: 15,
        totalDurationMax: 15,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      prompt_expansion_mode: {
        title: '提示词扩写',
        type: 'string',
        enum: ['disabled', 'balanced', 'quality'],
        labels: { disabled: '关闭', balanced: '均衡', quality: '质量优先' },
        default: 'balanced',
      },
    },
  },
  channels: [{ channel: 'minimax', id: 'MiniMax-H3-Max' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://platform.minimax.cn/docs/api-reference/video-generation-v2-create',
      checkedAt: '2026-11-06',
    },
  },
  source: {
    url: 'https://platform.minimax.cn/docs/api-reference/video-generation-v2-create',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
