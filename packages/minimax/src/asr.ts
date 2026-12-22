/**
 * MiniMax 语音识别：multipart 上传音频，同步返回全文、分段时间戳和说话人。
 * 2026-12-22 核对 https://platform.minimax.cn/docs/api-reference/speech-to-text
 */
import {
  ProviderError,
  type AdapterContext,
  type AdapterRequest,
  type ModelDeclaration,
  type SubmitResult,
} from '@modelbay/core'
import { readAsset } from '@modelbay/shared'
import { arr, asJson, requestJson } from './http'
import { optionSource } from './util'

const ASR_PATH = '/v1/speech_to_text'

const EXTENSIONS: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/aiff': 'aiff',
  'audio/x-aiff': 'aiff',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/aac': 'aac',
  'audio/opus': 'opus',
  'audio/ogg': 'ogg',
}

export async function transcribe(
  request: AdapterRequest<'audio.transcribe'>,
  model: string,
  spec: ModelDeclaration,
  ctx: AdapterContext,
): Promise<SubmitResult> {
  const { input } = request
  const file = await readAsset(ctx, input.audio)
  const mime = (file.mime || input.audio.mime || '').split(';')[0]!.trim().toLowerCase()
  const extension = EXTENSIONS[mime]
  if (!extension)
    throw new ProviderError('invalid_input', `MiniMax 语音识别不支持该音频格式：${mime || '未知'}`)
  const { maxMB, maxDuration } = spec.limits?.media?.audio ?? {}
  if (!file.data.length) throw new ProviderError('invalid_input', '待识别的音频为空')
  if (maxMB !== undefined && file.data.length > maxMB * 1024 * 1024)
    throw new ProviderError('invalid_input', `待识别的音频不能超过 ${maxMB} MB`)
  if (maxDuration !== undefined && file.duration !== undefined && file.duration > maxDuration)
    throw new ProviderError('invalid_input', `待识别的音频不能超过 ${maxDuration} 秒`)
  const level = optionSource(input).timestamp_level
  if (level !== undefined && level !== null && level !== 'sentence' && level !== 'word')
    throw new ProviderError('invalid_input', 'timestamp_level 须为 sentence 或 word')

  const form = new FormData()
  form.set('model', model)
  // 只有 verbose_json 带时间戳和说话人，价格与 json 相同（按音频时长计费）
  form.set('response_format', 'verbose_json')
  if (level) form.set('timestamp_level', level)
  form.set('file', new Blob([new Uint8Array(file.data)], { type: mime }), `audio.${extension}`)
  const data = await requestJson(ctx, ASR_PATH, form, {
    // 语种走请求头，不传时按混合语言识别
    ...(input.language ? { extraHeaders: { language: input.language } } : {}),
  })
  if (typeof data.text !== 'string')
    throw new ProviderError('unknown', 'MiniMax 语音识别没有返回文本')
  const segments = arr(data.segments).flatMap((item) => {
    const { start, end, text, speaker } = asJson(item)
    if (typeof start !== 'number' || typeof end !== 'number' || typeof text !== 'string') return []
    return [{ start, end, text, ...(typeof speaker === 'string' ? { speaker } : {}) }]
  })
  return {
    state: 'succeeded',
    outputs: [
      { type: 'text', text: data.text },
      ...(segments.length ? [{ type: 'json' as const, value: { segments } }] : []),
    ],
    ...(typeof data.duration === 'number' ? { usage: { seconds: data.duration } } : {}),
  }
}
