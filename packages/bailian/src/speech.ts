/** 语音合成与同步语音识别的统一能力入口；各协议的请求体在 tts.ts、asr.ts。 */
import {
  ProviderError,
  toModelInfo,
  type AdapterContext,
  type AdapterRequest,
  type CapabilityInput,
  type ModelDeclaration,
  type ProviderOutput,
  type SubmitResult,
} from '@modelbay/core'
import { transcribeAudio } from './asr'
import { asJson, bailianSettings, requestJson, type Json } from './http'
import { directMedia, modelLimits, type Resolved } from './media'
import { optionsProblem } from './options'
import { fileOutput } from './tasks'
import {
  audioFile,
  defaultVoiceFor,
  parseUsage,
  QWEN_TTS_PATH,
  synthesizeQwenAudioTts,
  synthesizeMinimaxTts,
  ttsModels,
} from './tts'

export async function synthesizeSpeech(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
  models: ModelDeclaration[],
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'audio.speech'>
  const tts = ttsModels(models)
  const known = tts.find((item) => item.id === model)
  const dedicated = models.find(
    (item) =>
      item.native?.includes('audio-generation') &&
      item.channels.some((ref) => ref.channel === 'bailian' && ref.id === model),
  )
  if (!known && dedicated)
    throw new ProviderError(
      'invalid_input',
      `${model} 是音频生成模型，请用 native 操作 audio-generation（MCP 工具 generate_audio）`,
    )
  if (known?.protocol === 'synthesizer') {
    // 官方的语速字段是 rate；parameters 里直接写了 rate 时以它为准
    const parameters = {
      ...(input.speed !== undefined ? { rate: input.speed } : {}),
      ...asJson(input.extra),
    }
    if (optionsProblem(known.declaration.optionsSchema, parameters))
      throw new ProviderError('invalid_input', `${model} 语音参数不符合声明`)
    const result = await synthesizeQwenAudioTts(
      ctx,
      {
        text: input.text,
        model,
        voice: input.voice,
        instructions: input.instruction,
        parameters,
      },
      tts,
    )
    return { state: 'succeeded', outputs: [fileOutput('audio', result.url)] }
  }
  if (known?.protocol === 'minimax') {
    // MiniMax 的语速在 voice_setting 里；SDK 的 speed 参数一并带过去
    const params = {
      ...asJson(input.extra),
      ...(input.speed !== undefined ? { speed: input.speed } : {}),
    }
    const spec = toModelInfo(known.declaration)
    if (optionsProblem(spec.optionsSchema, params))
      throw new ProviderError('invalid_input', '百炼 MiniMax 语音参数无效')
    const limits = modelLimits(resolved)
    const maxText = limits.promptMaxLength ?? 600
    // 平台按 Unicode 码点计字数
    // oxlint-disable-next-line typescript/no-misused-spread -- 平台按 Unicode 码点计字数
    const length = [...input.text].length
    if (!input.text.trim() || length > maxText)
      throw new ProviderError('invalid_input', `MiniMax 语音文本须为 1–${maxText} 字符`)
    const result = await synthesizeMinimaxTts(
      ctx,
      {
        text: input.text,
        model,
        voice: input.voice,
        instructions: input.instruction,
        language:
          typeof (input as Json).language === 'string'
            ? String((input as Json).language)
            : undefined,
        parameters: params,
      },
      tts,
    )
    return {
      state: 'succeeded',
      outputs: [result.output],
      ...(result.usage ? { usage: result.usage } : {}),
    }
  }
  const limits = modelLimits(resolved)
  // 平台按 Unicode 码点计字数
  // oxlint-disable-next-line typescript/no-misused-spread -- 平台按 Unicode 码点计字数
  const length = [...input.text].length
  const maxText = limits.promptMaxLength ?? 600
  if (!input.text.trim() || length > maxText)
    throw new ProviderError('invalid_input', `千问语音文本须为 1–${maxText} 字符`)
  if (
    limits.instruction === false &&
    (input.instruction ||
      ['instruction', 'instructions', 'optimize_instructions'].some(
        (field) => input.extra?.[field] !== undefined,
      ))
  )
    throw new ProviderError('invalid_input', 'qwen3-tts-flash 不支持语气指令，请使用豆包语音')
  if (limits.speed === false && input.speed !== undefined && input.speed !== 1)
    throw new ProviderError(
      'invalid_input',
      '千问 TTS 不支持 speed 参数；可使用 instruct 模型描述语速',
    )
  const settings = bailianSettings(ctx)
  const voice =
    input.voice ||
    (typeof settings.voice === 'string' && settings.voice) ||
    defaultVoiceFor(tts, model, true) ||
    ''
  const data = await requestJson(ctx, known?.endpoint ?? QWEN_TTS_PATH, {
    model,
    input: {
      ...input.extra,
      text: input.text,
      voice,
      language_type:
        (typeof (input as Json).language === 'string' && (input as Json).language) ||
        (typeof settings.language === 'string' && settings.language) ||
        'Auto',
    },
  })
  return { state: 'succeeded', outputs: [audioFile(data)], usage: parseUsage(data) }
}

export async function transcribe(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
  models: ModelDeclaration[],
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'audio.transcribe'>
  if (input.audio?.kind !== 'audio')
    throw new ProviderError('invalid_input', '语音识别需要音频素材')
  const result = await transcribeAudio(
    ctx,
    {
      model,
      audio: directMedia(input.audio, resolved) ?? input.audio,
      language: input.language,
      parameters: input.extra,
    },
    models,
  )
  const outputs: ProviderOutput[] = [{ type: 'text', text: result.text }]
  if (result.sentences?.length) {
    const segments = result.sentences.flatMap((sentence) =>
      typeof sentence.begin_time === 'number' &&
      typeof sentence.end_time === 'number' &&
      typeof sentence.text === 'string'
        ? [
            {
              start: sentence.begin_time / 1000,
              end: sentence.end_time / 1000,
              text: sentence.text,
            },
          ]
        : [],
    )
    outputs.push({ type: 'json', value: { segments, sentences: result.sentences } })
  }
  return { state: 'succeeded', outputs, usage: parseUsage({ usage: result.usage }) }
}
