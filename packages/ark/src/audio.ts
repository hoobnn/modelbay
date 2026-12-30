/** 方舟音频走同步接口。响应里的 id 只用于追踪请求，不能交给视频任务轮询。 */
import {
  ProviderError,
  isSelectable,
  parseModelRef,
  resolveModel,
  selectNativeModel,
  type AdapterContext,
  type ModelDeclaration,
  type ProviderOutput,
  type SubmitResult,
} from '@modelbay/core'
import { bearerJsonHeaders } from '@modelbay/shared'
import { audioBody } from './audio-input'
import { asJson, request, type Json, type TransportMessages } from './http'
import { remoteFile } from './media'
import type { ReferenceVideoUploader } from './reference'

const audioTypes = new Map<string, [string, string]>([
  ['wav', ['audio/wav', 'wav']],
  ['mp3', ['audio/mpeg', 'mp3']],
  ['pcm', ['audio/pcm', 'pcm']],
  ['ogg_opus', ['audio/ogg', 'ogg']],
])

function parseAudio(data: Json, requestedFormat: unknown, video: unknown): SubmitResult {
  const content = asJson(data.content)
  const format = String(data.output_format ?? requestedFormat)
  const type = audioTypes.get(format)
  if (!type || !Array.isArray(content.audios) || !content.audios.length)
    throw new ProviderError('unknown', '方舟未返回有效的音频结果，请核对请求记录，勿重复提交')
  const [mime, ext] = type
  const outputs: ProviderOutput[] = content.audios.map((item, index) => {
    const track = asJson(item)
    return {
      ...remoteFile(track.url, 'audio', mime),
      name: `audio-${index + 1}.${ext}`,
      ...(typeof track.type === 'string' ? { role: track.type } : {}),
      ...(typeof track.description === 'string' ? { description: track.description } : {}),
    }
  })
  if (content.video_url) {
    const mov = [content.video_url, video].some(
      (url) => typeof url === 'string' && /\.mov(?:[?#]|$)/i.test(url),
    )
    outputs.push({
      ...remoteFile(content.video_url, 'video', mov ? 'video/quicktime' : 'video/mp4'),
      name: mov ? 'video.mov' : 'video.mp4',
    })
  }
  for (const role of ['subtitles', 'subtitles_source']) {
    const files = content[role]
    if (files == null) continue
    if (!Array.isArray(files)) throw new ProviderError('unknown', '方舟返回无效的字幕列表')
    for (const file of files) {
      const { format, url } = asJson(file)
      if (format !== 'srt' && format !== 'jsonl')
        throw new ProviderError('unknown', '方舟返回未知的字幕格式')
      outputs.push({
        ...remoteFile(
          url,
          'subtitle',
          format === 'srt' ? 'application/x-subrip' : 'application/x-ndjson',
        ),
        name: `${role}.${format}`,
        role,
      })
    }
  }
  const { id, model, created, audio_config, dubbing_config, usage } = data
  outputs.push({
    type: 'json',
    value: { id, model, created, output_format: format, audio_config, dubbing_config, usage },
  })
  // 计费依据是模型输出总时长。分轨时可能是多轨之和，不能用后处理后的时长代替。
  const duration = asJson(usage).duration_ms
  return {
    state: 'succeeded',
    outputs,
    ...(typeof duration === 'number' && duration >= 0
      ? { usage: { seconds: duration / 1000 } }
      : {}),
  }
}

/** 按量和套餐的 ID 都能定位声明，只取目标渠道的条目。显式写了别的渠道前缀时不改走本渠道。 */
function audioModel(models: ModelDeclaration[], ref: unknown, channel: string) {
  if (ref === undefined) return selectNativeModel(models, 'audio-generation', channel)
  if (typeof ref !== 'string') return null
  const prefix = parseModelRef(ref)?.channel
  if (prefix !== undefined && prefix !== channel) return null
  const id = prefix === undefined ? ref : ref.slice(prefix.length + 1)
  const declaration = resolveModel(models, id)?.declaration
  const entry = declaration?.channels.find((item) => item.channel === channel)
  return declaration && entry ? { declaration, channel: entry } : null
}

export interface AudioCall {
  /** 计费渠道：`ark` 或 `ark-plan` */
  channel: string
  ctx: AdapterContext
  models: ModelDeclaration[]
  baseURL: string
  apiKey: string
  label: string
  messages: TransportMessages
  uploadVideo?: ReferenceVideoUploader
}

export async function generateAudio(call: AudioCall, input: Json): Promise<SubmitResult> {
  const { model, ...params } = input
  const { models, ctx, label, messages, apiKey, uploadVideo } = call
  const resolved = audioModel(models, model, call.channel)
  if (
    !resolved ||
    !resolved.channel.endpoint ||
    !isSelectable(resolved.declaration) ||
    !resolved.declaration.native?.includes('audio-generation')
  )
    throw new ProviderError('invalid_input', `请选择 ${call.channel} 渠道的可用音频生成模型`)
  const { channel, declaration } = resolved
  const body = await audioBody({ ctx, declaration, uploadVideo }, channel.id, params)
  const limit = declaration.limits?.requestMaxMB
  const data = await request({
    ctx,
    label,
    messages,
    method: 'POST',
    url: `${call.baseURL}${channel.endpoint}`,
    headers: bearerJsonHeaders(apiKey),
    body: JSON.stringify(body),
    ...(limit !== undefined ? { maxBodyBytes: limit * 1024 * 1024 } : {}),
    secrets: [apiKey],
  })
  const properties = asJson(declaration.optionsSchema?.properties)
  const format = body.output_format ?? asJson(properties.output_format).default
  return parseAudio(data, format, params.reference_video ?? params.dubbing_video)
}
