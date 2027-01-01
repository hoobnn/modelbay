import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/happywan',
  id: 'happywan',
  title: 'happywan',
  capabilities: ['video.generate'],
  // 提示词超过上限时任务失败（不再自动截断），2027-01-01 核对；媒体限制核对于 2026-12-22，套餐的分辨率以 Token Plan 文档为准。
  // https://docs.bailian.console.aliyun.com/zh/model-studio/happywan-video-generation-api-reference
  limits: {
    promptMaxLength: 25000,
    aspectRatios: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    resolutions: ['480P', '720P', '1080P'],
    defaultResolution: '1080P',
    duration: { min: 2, max: 45, adaptive: -1 },
    references: { max: 50 },
    referenceMedia: { video: 10, audio: 10 },
    videoModes: ['text', 'image', 'lastFrame', 'frames', 'reference'],
    optionalVideoPrompt: true,
    outputFormats: ['mp4', 'mov'],
    seed: false,
    media: {
      image: {
        mime: [
          'image/jpeg',
          'image/png',
          'image/bmp',
          'image/webp',
          'image/heic',
          'image/heif',
          'image/tiff',
          'image/gif',
        ],
        minEdge: 240,
        maxEdge: 8000,
        minRatio: 0.125,
        maxRatio: 8,
        maxMB: 30,
      },
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        minEdge: 240,
        maxEdge: 4096,
        minRatio: 0.125,
        maxRatio: 8,
        minDuration: 2,
        maxDuration: 45,
        totalDurationMax: 45,
        maxMB: 200,
      },
      audio: {
        mime: ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3'],
        minDuration: 2,
        maxDuration: 45,
        totalDurationMax: 45,
        maxMB: 15,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      reference_task_type: {
        title: '任务类型',
        type: 'string',
        enum: ['auto', 'reference', 'edit', 'extend'],
        default: 'auto',
      },
      adaptive_duration: { title: '自动时长', type: 'boolean' },
      watermark: { title: '水印', type: 'boolean' },
      return_last_frame: { title: '返回尾帧', type: 'boolean' },
      output_format: { title: '视频格式', type: 'string', enum: ['mp4', 'mov'] },
    },
  },
  channels: [
    // 官方示例只写业务空间专属域名；2026-12-22 实测公共域名同样受理按量请求
    {
      channel: 'bailian',
      id: 'happywan',
      protocol: 'happywan',
      source: {
        url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/happywan-video-generation-api-reference',
        checkedAt: '2026-12-22',
      },
    },
    {
      channel: 'bailian-plan',
      id: 'happywan',
      agentOnly: true,
      protocol: 'happywan',
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'happywan',
      agentOnly: true,
      protocol: 'happywan',
      source: qwenPersonalSource,
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-video-generation',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-video-generation',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
