import type { ModelDeclaration } from '@modelbay/core'

// 核对日期 2026-12-30。音频格式、采样率和任务约束以接口页为准，目录只列出部分输出格式。
// https://docs.volcengine.com/docs/ark/generate-audio-api?lang=zh
// https://docs.volcengine.com/docs/ark/seed-audio-1-5?lang=zh
const sampleRates = [8000, 16000, 24000, 32000, 44100, 48000]
const audioMime = ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3']
const term = {
  type: 'string',
  minLength: 1,
  maxLength: 50,
  pattern: '^\\s*\\S+(?:\\s+\\S+){0,4}\\s*$',
}

export default {
  canonicalId: 'volc/doubao-seed-audio-1-5-261128',
  id: 'doubao-seed-audio-1-5-261128',
  title: 'Doubao Seed Audio 1.5',
  description: '方舟同步音频生成，支持文本及多模态参考、音频分轨与视频翻配。',
  capabilities: ['audio.music', 'audio.sfx'],
  native: ['audio-generation'],
  channels: [
    {
      channel: 'ark',
      id: 'doubao-seed-audio-1-5-261128',
      endpoint: '/contents/generations',
      default: true,
      source: {
        url: 'https://docs.volcengine.com/docs/ark/seed-audio-1-5?lang=zh',
        checkedAt: '2026-12-30',
      },
    },
    {
      channel: 'ark-plan',
      id: 'doubao-seed-audio-1.5',
      // 套餐文档没有单列音频接口。2026-12-30 用空 content 请求套餐地址下的同一路径，
      // 该 ID 返回「content is required」，套餐外的 ID 返回 UnsupportedModel。
      endpoint: '/contents/generations',
      default: true,
      description: 'Agent Plan 仅 Large 及以上套餐支持',
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-30',
      },
    },
  ],
  aliases: { official: [], short: [] },
  limits: {
    requestMaxMB: 128,
    promptMaxLength: 10000,
    // 官方不接受 duration 字段，时长写在提示词中。
    duration: false,
    sampleRates,
    sampleRatesByFormat: { ogg_opus: [48000] },
    media: {
      audio: { mime: audioMime, maxMB: 15, minDuration: 2, maxDuration: 30, totalDurationMax: 180 },
      separateAudio: { mime: audioMime, maxMB: 90, minDuration: 2, maxDuration: 360 },
      image: {
        mime: [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/bmp',
          'image/tiff',
          'image/gif',
          'image/heic',
          'image/heif',
        ],
        maxMB: 10,
        minEdge: 300,
        maxEdge: 6000,
        minRatio: 0.4,
        maxRatio: 2.5,
      },
      // 本地视频经上传器生成 HTTPS URL。已授权的 tos:// 对象直接交给上游校验。
      video: {
        mime: ['video/mp4', 'video/quicktime'],
        maxMB: 200,
        minDuration: 4,
        maxDuration: 360,
        minEdge: 300,
        maxEdge: 6000,
        minRatio: 0.4,
        maxRatio: 2.5,
        minPixels: 172800,
        maxPixels: 2086876,
        minFrameRate: 12,
        maxFrameRate: 60,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      reference_audios: {
        title: '参考音频或音色',
        description:
          '按提示词中的音频编号排列。可传 wav、mp3、speaker:// 音色或 file:// 音色 ID。可与参考视频组合。',
        type: 'array',
        minItems: 1,
        maxItems: 6,
        items: { type: 'string', minLength: 1 },
      },
      reference_image: {
        title: '参考图片',
        description: '不能与音频或视频混用。',
        type: 'string',
        minLength: 1,
      },
      reference_video: {
        title: '参考视频',
        description: 'mp4 或 mov，支持 HTTPS 或已授权的 tos:// 地址。',
        type: 'string',
        minLength: 1,
      },
      separate_audio: {
        title: '待分轨音频',
        description: '用 prompt 指定分轨方式，可合并音轨。最多输出 6 轨。',
        type: 'string',
        minLength: 1,
      },
      dubbing_video: {
        title: '待翻配视频',
        description: '只传视频和翻配配置，不传提示词或参考素材。',
        type: 'string',
        minLength: 1,
      },
      output_format: {
        title: '音频格式',
        type: 'string',
        enum: ['wav', 'mp3', 'pcm', 'ogg_opus'],
        default: 'wav',
      },
      audio_config: {
        title: '音频参数',
        type: 'object',
        additionalProperties: false,
        description: '分轨和翻配只接受采样率。其他任务可调整语速、音量和音调。',
        properties: {
          sample_rate: {
            title: '采样率',
            type: 'integer',
            enum: sampleRates,
            description: 'ogg_opus 仅支持 48000 Hz，其余格式默认 44100 Hz。',
          },
          speech_rate: { title: '语速', type: 'integer', minimum: -50, maximum: 100, default: 0 },
          loudness_rate: { title: '音量', type: 'integer', minimum: -50, maximum: 100, default: 0 },
          pitch_rate: { title: '音调', type: 'integer', minimum: -12, maximum: 12, default: 0 },
        },
      },
      dubbing_config: {
        title: '翻配配置',
        type: 'object',
        additionalProperties: false,
        required: ['target_language'],
        properties: {
          target_language: {
            title: '目标语言',
            type: 'string',
            enum: [
              'zh',
              'en',
              'ja',
              'ko',
              'de',
              'fr',
              'pt-BR',
              'th',
              'id',
              'vi',
              'ms',
              'fil',
              'it',
              'ru',
              'nl',
              'pl',
              'tr',
              'sv',
              'es-ES',
              'es-MX',
              'ar',
              'pt-PT',
              'fi',
              'da',
              'no',
              'cs',
              'hu',
              'el',
              'ro',
              'hi',
            ],
          },
          dialogue_enhancement: {
            title: '人声增强',
            type: 'string',
            enum: ['off', 'low', 'medium', 'high'],
            default: 'off',
          },
          loudness_mode: {
            title: '响度模式',
            description: 'fixed 统一到标准响度，adaptive 与源视频的响度保持一致。',
            type: 'string',
            enum: ['fixed', 'adaptive'],
            default: 'fixed',
          },
          glossaries: {
            title: '术语或热词',
            description: '省略 target 表示热词。每项最多 50 个字符或 5 个单词。与自定义字幕互斥。',
            type: 'array',
            maxItems: 20,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['source'],
              properties: { source: term, target: term },
            },
          },
          custom_subtitle: {
            title: '外部目标语言字幕',
            description:
              '提供 UTF-8 SRT 的 HTTP(S) 或 tos:// 地址。按字幕配音，跳过自动翻译，不返回字幕文件。每句不超过 15 秒。',
            type: 'object',
            additionalProperties: false,
            required: ['format', 'url'],
            properties: {
              format: { type: 'string', enum: ['srt'] },
              url: { type: 'string', minLength: 1 },
            },
          },
        },
      },
      include: {
        title: '附加产物',
        type: 'array',
        description: '仅含视频的任务可返回视频。源字幕仅用于翻配。分轨不支持附加产物。',
        items: {
          type: 'string',
          enum: [
            'video_url',
            'subtitles.srt',
            'subtitles.jsonl',
            'subtitles_source.srt',
            'subtitles_source.jsonl',
          ],
        },
      },
      watermark: { title: '音频水印', type: 'boolean', default: false },
    },
  },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/generate-audio-api?lang=zh',
    checkedAt: '2026-12-30',
  },
} satisfies ModelDeclaration
