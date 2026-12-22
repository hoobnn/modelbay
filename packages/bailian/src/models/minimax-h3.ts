import type { ModelDeclaration } from '@modelbay/core'

// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/minimax-video-generation-api-reference（2026-12-22 核对）
export default {
  canonicalId: 'minimax/MiniMax-H3',
  id: 'MiniMax/MiniMax-H3',
  title: 'MiniMax-H3（百炼）',
  description: '文生、首尾帧或多模态参考生视频，4–15 秒。需先在百炼控制台开通 MiniMax。',
  capabilities: ['video.generate'],
  limits: {
    promptMaxLength: 7000,
    aspectRatios: ['auto', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    resolutions: ['768P', '2K'],
    defaultResolution: '768P',
    duration: { min: 4, max: 15, default: 5 },
    videoModes: ['text', 'image', 'lastFrame', 'frames', 'reference'],
    references: { max: 9 },
    referenceMedia: { video: 3, audio: 3, audioOnly: true },
    negativePrompt: false,
    seed: false,
    audio: false,
    media: {
      image: {
        mime: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
        minEdge: 256,
        maxEdge: 5760,
        minRatio: 0.4,
        maxRatio: 2.5,
        maxMB: 30,
      },
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        minEdge: 256,
        maxEdge: 5760,
        minRatio: 0.4,
        maxRatio: 2.5,
        minDuration: 2,
        maxDuration: 15,
        totalDurationMax: 15,
        videoCodecs: ['h264', 'hevc'],
        audioCodecs: ['aac', 'mp3'],
        minFrameRate: 23.976,
        maxFrameRate: 60,
        maxMB: 50,
      },
      audio: {
        mime: ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3'],
        minDuration: 2,
        maxDuration: 15,
        totalDurationMax: 15,
        maxMB: 15,
      },
    },
  },
  optionsSchema: { type: 'object', properties: { watermark: { title: '水印', type: 'boolean' } } },
  channels: [{ channel: 'bailian', id: 'MiniMax/MiniMax-H3', protocol: 'minimax-video' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/model-list-video-generation',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/minimax-video-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
