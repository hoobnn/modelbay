import type { ModelDeclaration } from '@modelbay/core'

/**
 * qwen-audio-4-asr：非实时语音识别，与 3.1 走同一条原生接口，识别结果在响应顶层而不在 output 里。
 *
 * 来源（2027-01-01 核对）：
 * - https://help.aliyun.com/zh/model-studio/qwen-audio-asr-http-api：「qwen-audio-4-asr 在响应顶层返回 sentence 和 text」；
 *   说话人分离用 diarization_enabled（3.1 是 speaker_diarization_enabled），acoustic_scene 仅适用于本模型
 * - https://help.aliyun.com/zh/model-studio/non-realtime-speech-recognition-user-guide：「时长 ≤5 分钟」
 * - https://help.aliyun.com/zh/model-studio/asr-model：「支持 153 个语种」
 */
export default {
  canonicalId: 'aliyun/qwen-audio-4-asr',
  id: 'qwen-audio-4-asr',
  title: 'Qwen-Audio-ASR 4',
  description:
    '非实时语音识别：单段 5 分钟内，支持 153 个语种及混用、说话人分离（diarization_enabled）、保留方言、热词，按音频时长计费。',
  capabilities: ['audio.transcribe'],
  limits: { media: { audio: { maxDuration: 300 } } },
  channels: [
    {
      channel: 'bailian',
      id: 'qwen-audio-4-asr',
      endpoint: '/api/v1/services/aigc/multimodal-generation/generation',
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/asr-model', checkedAt: '2027-01-01' },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/qwen-audio-asr-http-api',
    checkedAt: '2027-01-01',
  },
} satisfies ModelDeclaration
