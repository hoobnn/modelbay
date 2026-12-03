import type { ModelDeclaration } from '@modelbay/core'

/**
 * qwen3-asr-flash：百炼的非实时语音识别模型（HTTP）。
 *
 * 来源：https://help.aliyun.com/zh/model-studio/asr-model（2026-11-05 核对）
 * 接口：OpenAI 兼容 `/compatible-mode/v1/chat/completions`，见
 * https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference（2026-11-11 核对）
 */
export default {
  canonicalId: 'aliyun/qwen3-asr-flash',
  id: 'qwen3-asr-flash',
  title: 'Qwen3-ASR-Flash',
  description: '非实时语音识别：HTTP 接口，转写音频为文本。',
  capabilities: ['audio.transcribe'],
  channels: [
    { channel: 'bailian', id: 'qwen3-asr-flash', endpoint: '/compatible-mode/v1/chat/completions' },
  ],
  aliases: { official: [], short: [] },
  default: true,
  // 官方原文（2026-12-03）：| 48 | qwen3-asr-flash | qwen-audio-3.1-asr-flash |
  lifecycle: {
    status: 'sunsetting',
    sunsetOn: '2027-03-01',
    source: { url: 'https://www.aliyun.com/notice/118917', checkedAt: '2026-12-03' },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/asr-model', checkedAt: '2026-11-05' },
} satisfies ModelDeclaration
