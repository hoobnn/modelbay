import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'aliyun/happywan-prime',
  id: 'happywan-prime',
  title: 'happywan-prime',
  capabilities: ['video.generate'],
  // 优速版：能力与 happywan 一致，另支持 4K 和 HDR，只在按量渠道提供。
  // 4K 专用的 UHD / DCI 画幅没有登记：UHD 与 16:9 输出相同，DCI（17:9）不是通用画幅。
  limits: {
    promptMaxLength: 25000,
    aspectRatios: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
    resolutions: ['480P', '720P', '1080P', '4K'],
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
      dynamic_range: {
        title: '动态范围',
        description: 'HDR 只支持 4K 分辨率',
        type: 'string',
        enum: ['sdr', 'hdr'],
        default: 'sdr',
      },
      watermark: { title: '水印', type: 'boolean' },
      return_last_frame: { title: '返回尾帧', type: 'boolean' },
      output_format: { title: '视频格式', type: 'string', enum: ['mp4', 'mov'] },
    },
  },
  channels: [{ channel: 'bailian', id: 'happywan-prime', protocol: 'happywan' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/happywan-video-generation-api-reference',
      checkedAt: '2026-12-22',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/happywan-video-generation-api-reference',
    checkedAt: '2026-12-22',
  },
} satisfies ModelDeclaration
