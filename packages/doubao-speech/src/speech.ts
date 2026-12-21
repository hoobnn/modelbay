/**
 * Doubao Speech TTS (unidirectional HTTP), including the three symbols reused by
 * `@modelbay/ark`'s Agent Plan TTS: `speechSettings`, `synthesizeSpeech`, `TTS_VOICES`.
 */
import { z } from 'zod'
import {
  fromBase64,
  ProviderError,
  type AdapterContext,
  type CapabilityInput,
  type ProviderOutput,
  type SubmitResult,
  type VoicePreset,
} from '@modelbay/core'
import { all } from './models/index'
import seedTts30 from './models/seed-tts-3-0'
import {
  API_KEY_NAMES,
  asJson,
  events,
  failure,
  firstSecret,
  incomplete,
  postRaw,
  readSecret,
  type Json,
} from './http'

/** 声明里出现过的全部采样率：宿主设置表单的可选值（具体模型的范围以它自己的声明为准）。 */
const DECLARED_SAMPLE_RATES = [...new Set(all.flatMap((model) => model.limits?.sampleRates ?? []))]
  .sort((a, b) => a - b)
  .map(String) as [string, ...string[]]

/** 按模型声明的 `limits.sampleRates` 检查采样率；声明外的模型（如自定义资源 ID）不检查。 */
export function checkSampleRate(model: string, sampleRate: number): void {
  const declared = all.find(
    (item) =>
      item.id === model || item.canonicalId === model || item.channels.some((c) => c.id === model),
  )
  const rates = declared?.limits?.sampleRates
  if (rates?.length && !rates.includes(sampleRate))
    throw new ProviderError('invalid_input', `${declared!.title} 采样率须为 ${rates.join(' / ')}`)
}

/**
 * 播客支持的采样率。
 * 来源：https://docs.volcengine.com/docs/6561/1668014（2026-11-06 核对）：
 * `audio_config.sample_rate`「音频采样率，可选值 [16000, 24000, 48000]」，默认 24000。
 */
export const PODCAST_SAMPLE_RATES = [16000, 24000, 48000] as const

/**
 * Default speech settings. Kept as a zod object so `.shape` / `.parse` stay available.
 * `.meta({ title })` is the label host settings forms show; hosts that do not expose
 * `speed` (it is a per-request option) drop it with `.omit({ speed: true })`.
 */
export const speechSettings = z.object({
  voice: z.string().min(1).default('zh_female_vv_uranus_bigtts').meta({ title: '默认音色 ID' }),
  format: z.enum(['mp3', 'wav']).default('mp3').meta({ title: '音频格式' }),
  sampleRate: z.enum(DECLARED_SAMPLE_RATES).default('24000').meta({ title: '采样率' }),
  speed: z.number().min(0.5).max(2).default(1).meta({ title: '语速' }),
})
export type SpeechSettings = z.output<typeof speechSettings>

/**
 * Resolve settings: the host's `ctx.settings` first, then the
 * `VOLC_SPEECH_*` secret/env fallback, then the schema defaults.
 * Explicit overrides win.
 */
export function resolveSpeechSettings(
  ctx: AdapterContext,
  overrides: Partial<SpeechSettings> = {},
): SpeechSettings {
  const hosted = ctx.settings ?? {}
  const pick = (name: string, secret: string) => {
    const value = hosted[name]
    if (typeof value === 'string' && value) return value
    if (typeof value === 'number') return String(value)
    return readSecret(ctx, secret)
  }
  const parsed = speechSettings.safeParse({
    voice: overrides.voice ?? pick('voice', 'VOLC_SPEECH_VOICE'),
    format: overrides.format ?? pick('format', 'VOLC_SPEECH_FORMAT'),
    sampleRate: overrides.sampleRate ?? pick('sampleRate', 'VOLC_SPEECH_SAMPLE_RATE'),
    speed: overrides.speed,
  })
  if (!parsed.success)
    throw new ProviderError('invalid_input', `豆包语音设置无效：${parsed.error.issues[0]?.message}`)
  return parsed.data
}

/** Voices suitable for short-drama characters in speech synthesis 2.0. */
export const TTS_VOICES: VoicePreset[] = [
  { id: 'zh_female_vv_uranus_bigtts', title: 'Vivi 2.0', gender: 'female' },
  { id: 'zh_female_xiaohe_uranus_bigtts', title: '小何 2.0', gender: 'female' },
  { id: 'zh_female_linjianvhai_uranus_bigtts', title: '邻家女孩 2.0', gender: 'female' },
  { id: 'zh_female_gaolengyujie_uranus_bigtts', title: '高冷御姐 2.0', gender: 'female' },
  { id: 'zh_female_wenroushunv_uranus_bigtts', title: '温柔淑女 2.0', gender: 'female' },
  {
    id: 'zh_female_zhixingnv_uranus_bigtts',
    title: '知性女声 2.0',
    gender: 'female',
    age: 'mature',
  },
  {
    id: 'zh_female_wenroumama_uranus_bigtts',
    title: '温柔妈妈 2.0',
    gender: 'female',
    age: 'mature',
  },
  { id: 'zh_female_popo_uranus_bigtts', title: '婆婆 2.0', gender: 'female', age: 'mature' },
  { id: 'zh_male_m191_uranus_bigtts', title: '云舟 2.0', gender: 'male' },
  { id: 'zh_male_taocheng_uranus_bigtts', title: '小天 2.0', gender: 'male' },
  { id: 'zh_male_shaonianzixin_uranus_bigtts', title: '少年梓辛 2.0', gender: 'male' },
  { id: 'zh_male_aojiaobazong_uranus_bigtts', title: '傲娇霸总 2.0', gender: 'male' },
  { id: 'zh_male_gaolengchenwen_uranus_bigtts', title: '高冷沉稳 2.0', gender: 'male' },
  { id: 'zh_male_baqiqingshu_uranus_bigtts', title: '霸气青叔 2.0', gender: 'male', age: 'mature' },
  {
    id: 'zh_male_yuanboxiaoshu_uranus_bigtts',
    title: '渊博小叔 2.0',
    gender: 'male',
    age: 'mature',
  },
  {
    id: 'zh_male_xuanyijieshuo_uranus_bigtts',
    title: '悬疑解说 2.0',
    gender: 'male',
    age: 'mature',
  },
]

export function text(value: unknown, name: string, max = 3000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new ProviderError('invalid_input', `${name} 必须是 1 至 ${max} 字的文本`)
  return value
}

export function customVoiceId(value: string): boolean {
  return (
    /^[A-Za-z][A-Za-z0-9_-]{6,254}[A-Za-z0-9]$/.test(value) &&
    !/^((?:S_|ICL_|MIX_|DiT_|BV)|[a-z]{2}_|(?:wvae|moon|mercury|venus|earth|mars|jupiter|saturn|uranus|neptune|pluto|umm)_)/i.test(
      value,
    ) &&
    !/_(?:bigtts|bigtts_cc|tob|cs_tob|streaming)$/i.test(value)
  )
}

/**
 * MCP 工具目录里的原始参数（`CapabilityInput` 之外的字段，随 input 原样带到适配器）。
 * SDK 调用不传这些字段，行为不变。
 */
export interface SpeechExtras {
  speech_rate?: unknown
  loudness_rate?: unknown
  pitch?: unknown
  language?: unknown
  format?: unknown
  sample_rate?: unknown
}

function integer(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value))
    throw new ProviderError('invalid_input', `${name} 须为整数`)
  return value
}

/** MCP 的 format / sample_rate 覆盖宿主设置；其余取值由 speechSettings 校验。 */
export function settingsOverrides(input: SpeechExtras): Partial<SpeechSettings> {
  const overrides: Partial<SpeechSettings> = {}
  if (typeof input.format === 'string') overrides.format = input.format as SpeechSettings['format']
  if (typeof input.sample_rate === 'number' || typeof input.sample_rate === 'string')
    overrides.sampleRate = String(input.sample_rate) as SpeechSettings['sampleRate']
  return overrides
}

/** Build the v3 TTS request body. */
export function buildSpeechRequest(
  model: string,
  input: CapabilityInput<'audio.speech'>,
  settings: SpeechSettings,
  plan = false,
): { path: string; resource: string; body: Json } {
  const content = text(input.text, '合成文本')
  const voice = input.voice ?? settings.voice
  if (plan && (voice.startsWith('S_') || customVoiceId(voice)))
    throw new ProviderError('invalid_input', 'Agent Plan 仅支持语音合成 2.0 预置音色')
  const cloned = voice.startsWith('S_') || customVoiceId(voice)
  if (model.startsWith('seed-icl-') && !cloned)
    throw new ProviderError('invalid_input', '声音复刻模型需要已创建的复刻或设计音色 ID')
  const resource = cloned ? (model === 'seed-icl-1.0' ? 'seed-icl-1.0' : 'seed-icl-2.0') : model
  // MCP 目录里的参数名是 instructions
  const instruction =
    input.instruction ?? (input as { instructions?: string | null }).instructions ?? undefined
  const speed = input.speed ?? settings.speed
  if (!Number.isFinite(speed) || speed < 0.5 || speed > 2)
    throw new ProviderError('invalid_input', '语速须在 0.5 至 2 之间')
  // 来源：https://docs.volcengine.com/docs/6561/1598757（2026-11-06 核对）
  // audio_params.speech_rate / loudness_rate 是 -50..100 的整数（100 为 2 倍）；
  // additions（JSON 字符串）里 context_texts 是语气指令（仅 2.0），explicit_language 指定语种，
  // post_process.pitch 是音调（-12..12）。MCP 给了整数 speech_rate 就原样传，否则由归一化 speed 换算。
  const extras = input as SpeechExtras
  const speechRate = integer(extras.speech_rate, 'speech_rate') ?? Math.round((speed - 1) * 100)
  const loudnessRate = integer(extras.loudness_rate, 'loudness_rate')
  const pitch = integer(extras.pitch, 'pitch')
  const additions: Json = {
    ...(instruction ? { context_texts: [instruction] } : {}),
    ...(typeof extras.language === 'string' && extras.language
      ? { explicit_language: extras.language }
      : {}),
    ...(pitch === undefined ? {} : { post_process: { pitch } }),
  }
  const body: Json = {
    req_params: {
      text: content,
      speaker: text(voice, '音色 ID'),
      audio_params: {
        format: settings.format === 'wav' ? 'pcm' : settings.format,
        sample_rate: Number(settings.sampleRate),
        speech_rate: speechRate,
        ...(loudnessRate === undefined ? {} : { loudness_rate: loudnessRate }),
      },
      additions: JSON.stringify(additions),
    },
  }
  return {
    path: plan ? '/api/v3/plan/tts/unidirectional' : '/api/v3/tts/unidirectional',
    resource,
    body,
  }
}

/**
 * 豆包语音合成 3.0：新域名、新路径，音色 ID 放在路径里，鉴权只认 `X-Api-Key`，请求体是扁平字段，
 * 响应是 JSONL 事件流（ready / audio / alignment / final / error）。
 * 来源：https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming（2026-11-27 核对）。
 */
const TTS3_HOST = 'https://voice.cn-beijing.volces.com'

/** Build the TTS 3.0 request (path carries the voice ID). */
export function buildSpeech3Request(
  input: CapabilityInput<'audio.speech'>,
  settings: SpeechSettings,
): { path: string; body: Json } {
  const { promptMaxLength, speed: speedLimits, speech } = seedTts30.limits
  const content = text(input.text, '合成文本', promptMaxLength)
  // 宿主默认音色是内置 2.0 音色时换成 3.0 默认音色。
  const voice =
    input.voice ??
    (TTS_VOICES.some((preset) => preset.id === settings.voice)
      ? speech.defaultVoice
      : settings.voice)
  const instruction =
    input.instruction ?? (input as { instructions?: string | null }).instructions ?? undefined
  const extras = input as SpeechExtras
  const speechRate = integer(extras.speech_rate, 'speech_rate')
  const loudnessRate = integer(extras.loudness_rate, 'loudness_rate')
  // MCP 沿用百分比刻度，3.0 接口接收倍率。
  const speed =
    speechRate === undefined ? (input.speed ?? settings.speed) : (100 + speechRate) / 100
  const volume = loudnessRate === undefined ? undefined : (100 + loudnessRate) / 100
  if (!Number.isFinite(speed) || speed < speedLimits.min || speed > speedLimits.max)
    throw new ProviderError(
      'invalid_input',
      `语速须在 ${speedLimits.min} 至 ${speedLimits.max} 之间`,
    )
  if (volume !== undefined && (volume < speech.volume.min || volume > speech.volume.max))
    throw new ProviderError(
      'invalid_input',
      `音量须在 ${speech.volume.min} 至 ${speech.volume.max} 之间`,
    )
  const pitch = integer(extras.pitch, 'pitch')
  if (pitch !== undefined && (pitch < speech.pitch.min || pitch > speech.pitch.max))
    throw new ProviderError(
      'invalid_input',
      `pitch 须在 ${speech.pitch.min} 至 ${speech.pitch.max} 之间`,
    )
  const body: Json = {
    text: content,
    model_id: seedTts30.id,
    ...(typeof extras.language === 'string' && extras.language
      ? { language_code: extras.language }
      : {}),
    output_format: {
      format: settings.format === 'wav' ? 'pcm' : settings.format,
      sample_rate: Number(settings.sampleRate),
    },
    voice_settings: {
      speed,
      ...(volume === undefined ? {} : { volume }),
      ...(pitch === undefined ? {} : { pitch }),
      ...(instruction ? { instructions: [instruction] } : {}),
    },
  }
  return {
    path: `/api/v3/text-to-speech/${encodeURIComponent(text(voice, '音色 ID'))}/streaming`,
    body,
  }
}

/** Decode the TTS 3.0 JSONL event stream into audio bytes. */
export function decodeSpeech3Stream(
  raw: string,
  ctx: AdapterContext,
  settings: SpeechSettings,
): Uint8Array {
  const chunks: Uint8Array[] = []
  let ended = false
  for (const packet of events(raw)) {
    if (packet.event === 'error') {
      const error = asJson(packet.error)
      throw failure(200, error.code, error.message, ctx)
    }
    if (
      packet.event === 'final' &&
      packet.is_final === true &&
      packet.reason === 'TTS_STREAM_FINAL_REASON_CLOSED'
    )
      ended = true
    if (packet.event !== 'audio') continue
    const data = packet.audio
    if (
      typeof data !== 'string' ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)
    )
      throw incomplete('豆包语音返回无效 Base64 音频')
    if (data) chunks.push(fromBase64(data))
  }
  if (!ended) throw incomplete('豆包语音未返回合成完成标记')
  const merged = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  if (!merged.length) throw incomplete('豆包语音未返回内嵌音频')
  return settings.format === 'wav' ? pcmWav(merged, Number(settings.sampleRate)) : merged
}

/** Decode concatenated base64 audio chunks from a chunked HTTP response. */
export function decodeAudioStream(
  raw: string,
  field: 'data' | 'audio',
  ctx: AdapterContext,
  settings: SpeechSettings,
  requireEnd = false,
): Uint8Array {
  const chunks: Uint8Array[] = []
  let ended = false
  for (const packet of events(raw)) {
    const code = packet.code
    if (code !== undefined && ![0, 20000000].includes(Number(code)))
      throw failure(200, code, packet.message, ctx)
    if (Number(code) === 20000000) ended = true
    const data = packet[field]
    if (data === undefined || data === null || data === '') continue
    if (
      typeof data !== 'string' ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)
    )
      throw incomplete('豆包语音返回无效 Base64 音频')
    chunks.push(fromBase64(data))
  }
  if (requireEnd && !ended) throw incomplete('豆包语音未返回合成完成标记')
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const merged = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  if (!merged.length) throw incomplete('豆包语音未返回内嵌音频')
  return settings.format === 'wav' && requireEnd
    ? pcmWav(merged, Number(settings.sampleRate))
    : merged
}

/** Wrap signed 16-bit little-endian mono PCM in a single RIFF/WAVE container. */
export function pcmWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  if (pcm.length % 2 !== 0) throw incomplete('豆包语音 PCM 音频缺少完整采样')
  const header = new Uint8Array(44)
  const view = new DataView(header.buffer)
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) header[offset + i] = value.charCodeAt(i)
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + pcm.length, true)
  writeAscii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, pcm.length, true)
  const out = new Uint8Array(44 + pcm.length)
  out.set(header, 0)
  out.set(pcm, 44)
  return out
}

/**
 * Synthesize speech (single submission, not submit/poll). This signature is consumed by
 * `@modelbay/ark` for the Agent Plan `doubao-seed-tts-2.0` model.
 */
export async function synthesizeSpeech(
  model: string,
  input: CapabilityInput<'audio.speech'>,
  ctx: AdapterContext,
  plan = false,
): Promise<SubmitResult> {
  const settings = resolveSpeechSettings(ctx, {
    ...settingsOverrides(input as SpeechExtras),
    ...(input.speed === undefined ? {} : { speed: input.speed }),
  })
  checkSampleRate(model, Number(settings.sampleRate))
  let data: Uint8Array
  if (!plan && (model === seedTts30.id || model === seedTts30.canonicalId)) {
    if (!firstSecret(ctx, API_KEY_NAMES))
      throw new ProviderError(
        'auth',
        '豆包语音合成 3.0 只支持 API Key：请配置 VOLC_SPEECH_API_KEY（或 DOUBAO_API_KEY）',
      )
    const { path, body } = buildSpeech3Request(input, settings)
    const response = await postRaw(ctx, path, body, {
      host: TTS3_HOST,
      requestIdHeader: 'X-Request-Id',
    })
    data = response.decode((raw) => decodeSpeech3Stream(raw, ctx, settings))
  } else {
    const { path, resource, body } = buildSpeechRequest(model, input, settings, plan)
    const response = await postRaw(ctx, path, body, { resource })
    data = response.decode((raw) => decodeAudioStream(raw, 'data', ctx, settings, true))
  }
  const output: ProviderOutput = {
    type: 'file',
    kind: 'audio',
    mime: settings.format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
    name: `doubao.${settings.format}`,
    data,
  }
  return { state: 'succeeded', outputs: [output] }
}

/** Parse a management/creation response body (HTTP 200 may still carry an error code). */
export function parseResponseBody(raw: string, ctx: AdapterContext): Json {
  let body: Json
  try {
    body = asJson(JSON.parse(raw))
  } catch {
    throw incomplete('豆包语音返回无效 JSON 对象')
  }
  const header = isJsonObject(body.header) ? body.header : body
  if (header.code !== undefined && ![0, 20000000].includes(Number(header.code)))
    throw failure(200, header.code, header.message, ctx)
  return isJsonObject(body.data) ? body.data : body
}

function isJsonObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
