import type { ModelDeclaration } from '@modelbay/core'

// 只在华北 2（北京）的业务空间专属域名提供；按首计费，有参考音频时单价更高。
// 参数与上下限：https://docs.bailian.console.aliyun.com/zh/model-studio/happyshrimp-music-generation-api-reference（2026-12-25 核对）
export default {
  canonicalId: 'aliyun/happyshrimp-2.0',
  id: 'happyshrimp-2.0',
  title: 'HappyShrimp 2.0 音乐生成',
  description:
    '按描述生成 10 秒至 10 分钟的歌曲或纯音乐，可自定义歌词，也可用最多 3 条参考音频翻唱、改编或编辑。需要业务空间专属域名。',
  capabilities: ['audio.music'],
  limits: {
    promptMaxLength: 5000,
    // 官方没有时长字段，时长写在提示词里
    duration: false,
    sampleRates: [44100],
    media: {
      audio: {
        mime: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav'],
        minBytes: 320 * 1024,
        maxMB: 25,
        minDuration: 10,
        maxDuration: 600,
      },
    },
  },
  optionsSchema: {
    type: 'object',
    properties: {
      lyrics: {
        title: '歌词',
        description: '原样演唱，可用 [Verse]、[Chorus] 等段落标签；不传由模型创作',
        type: 'string',
        maxLength: 5000,
      },
      title: { title: '歌名', description: '不传由模型生成', type: 'string', maxLength: 50 },
      ref_audios: {
        title: '参考音频',
        description:
          '最多 3 条 MP3 或 WAV，提示词里按顺序用「音频1」「音频2」引用；只用其中一段时同时给 start_ms 和 end_ms',
        type: 'array',
        minItems: 1,
        maxItems: 3,
        items: {
          anyOf: [
            { type: 'string', minLength: 1 },
            {
              type: 'object',
              additionalProperties: false,
              required: ['url'],
              properties: {
                url: { type: 'string', minLength: 1 },
                tags: {
                  description: '素材类型，如 人声、完整歌曲、歌曲小样、乐器分轨',
                  type: 'array',
                  maxItems: 3,
                  items: { type: 'string', maxLength: 10 },
                },
                start_ms: { type: 'integer', minimum: 0 },
                end_ms: { type: 'integer', minimum: 1 },
              },
            },
          ],
        },
      },
      enable_aigc_watermark: {
        title: '可听水印',
        description: '官方默认 true，在歌曲结尾播报「当前内容由AI生成」',
        type: 'boolean',
      },
    },
  },
  // 只作百炼渠道内的默认，不改变 SDK 未指定模型时的选择
  channels: [{ channel: 'bailian', id: 'happyshrimp-2.0', default: true }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/happyshrimp-2-0',
      checkedAt: '2026-12-25',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/happyshrimp-music-generation-api-reference',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
