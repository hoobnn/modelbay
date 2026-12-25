/**
 * Seed Audio 的 content.role 决定任务类型。先检查任务组合和全部参数，再读取本地素材，
 * 最后才上传视频。上游请求体只包含声明放行的选项和这里组装的 content。
 */
import {
  ProviderError,
  mediaRequirementProblems,
  toBase64,
  type AdapterContext,
  type MediaRequirement,
  type ModelDeclaration,
} from '@modelbay/core'
import { optionKeys, validateOptions } from '@modelbay/shared'
import { readFile } from './files'
import { asJson, type Json } from './http'
import type { ReferenceVideoUploader } from './reference'

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

/** 音色 ID 使用 file://，与本地 file:/// 路径分开识别。 */
function remote(source: string, allowTos: boolean): boolean {
  if (!/^(?:https?|tos):/i.test(source)) return false
  let url: URL
  try {
    url = new URL(source)
  } catch {
    return invalid('素材地址格式错误')
  }
  if (!url.hostname || url.username || url.password || !/^(?:https?|tos):\/\//i.test(source))
    invalid('素材地址须包含主机名且不能携带用户名或密码')
  if (url.protocol === 'tos:' && (!allowTos || !url.pathname.slice(1)))
    invalid('tos:// 仅用于视频或字幕，须指定对象路径')
  return true
}

function checkOptions(declaration: ModelDeclaration, prompt: unknown, options: Json): void {
  const keys = optionKeys(declaration.optionsSchema)
  const unsupported = Object.keys(options).filter((key) => !keys.includes(key))
  if (unsupported.length) invalid(`音频生成不支持参数：${unsupported.join('、')}`)
  validateOptions(declaration, options)
  const {
    reference_image,
    reference_audios,
    reference_video,
    separate_audio,
    dubbing_video,
    dubbing_config,
    include,
    audio_config,
    output_format,
  } = options
  const references = reference_image || reference_audios || reference_video
  if (reference_image && (reference_audios || reference_video))
    invalid('参考图不能与参考音频或视频同时提供')
  if ((references && (separate_audio || dubbing_video)) || (separate_audio && dubbing_video))
    invalid('参考生成、音频分轨、视频翻配不能混用')
  if (dubbing_video) {
    if (prompt !== undefined) invalid('视频翻配不接受 prompt')
    if (!dubbing_config) invalid('视频翻配需要 dubbing_config.target_language')
    const { custom_subtitle, glossaries } = asJson(dubbing_config)
    if (custom_subtitle && glossaries) invalid('自定义字幕与术语表不能同时提供')
    if (custom_subtitle && !remote(String(asJson(custom_subtitle).url), true))
      invalid('自定义字幕需要 HTTP(S) 或 tos:// 地址')
  } else {
    if (dubbing_config) invalid('仅视频翻配可使用 dubbing_config')
    if (typeof prompt !== 'string' || !prompt.trim()) invalid('音频生成和分轨需要非空 prompt')
    const max = declaration.limits?.promptMaxLength
    if (max !== undefined && prompt.length > max && Array.from(prompt).length > max)
      invalid(`prompt 最多 ${max} 个字符`)
  }
  const config = asJson(audio_config)
  if ((separate_audio || dubbing_video) && Object.keys(config).some((key) => key !== 'sample_rate'))
    invalid('音频分轨和视频翻配的 audio_config 仅支持 sample_rate')
  const rates = declaration.limits?.sampleRatesByFormat?.[String(output_format)]
  if (rates && config.sample_rate !== undefined && !rates.includes(Number(config.sample_rate)))
    invalid(`${String(output_format)} 仅支持采样率 ${rates.join('、')} Hz`)
  if (Array.isArray(include)) {
    if (separate_audio && include.length) invalid('音频分轨不支持附加产物')
    if (include.includes('video_url') && !reference_video && !dubbing_video)
      invalid('需要视频输入才能返回 video_url')
    if (!dubbing_video && include.some((item) => String(item).startsWith('subtitles_source.')))
      invalid('仅视频翻配支持源语言字幕')
  }
}

type Role =
  | 'reference_audio'
  | 'reference_image'
  | 'reference_video'
  | 'separate_audio'
  | 'dubbing_video'

function sourceRule(declaration: ModelDeclaration, role: Role): MediaRequirement | undefined {
  const media = declaration.limits?.media
  if (role === 'separate_audio') return media?.separateAudio
  if (role === 'reference_audio') return media?.audio
  if (role === 'reference_image') return media?.image
  return media?.video
}

function dataMime(mime: string): string {
  if (mime === 'audio/mpeg') return 'audio/mp3'
  if (mime === 'audio/x-wav') return 'audio/wav'
  return mime
}

/** 已编码的输入在本地按字节数预检，无需把整段音频解码后再编码。 */
function checkData(
  source: string,
  rule: MediaRequirement | undefined,
  title: string,
  role: Role,
): string {
  const header = /^data:([\w.+-]+\/[\w.+-]+);base64,/i.exec(source)
  if (!header) invalid('本地图片或音频需使用带 MIME 类型的 Base64 Data URI')
  const mime = header[1]!.toLowerCase()
  const encoded = source.slice(header[0].length)
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  if (
    !encoded ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) ||
    encoded.length % 4 === 1 ||
    (padding && encoded.length % 4 !== 0)
  )
    invalid('Base64 素材编码无效')
  const size = Math.floor((encoded.length * 3) / 4) - padding
  const [problem] = mediaRequirementProblems(rule, { mime, size }, { title, label: role })
  if (problem) invalid(problem)
  return `data:${dataMime(mime)};base64,${encoded}`
}

interface InputContext {
  ctx: AdapterContext
  declaration: ModelDeclaration
  uploadVideo?: ReferenceVideoUploader
}

async function material(call: InputContext, source: string, role: Role): Promise<string> {
  const { ctx, declaration, uploadVideo } = call
  const { title } = declaration
  const kind = role === 'reference_image' ? 'image' : role.endsWith('_video') ? 'video' : 'audio'
  const rule = sourceRule(declaration, role)
  const value = source.trim()
  if (!value) invalid(`${role} 不能为空`)
  if (remote(value, kind === 'video')) return value
  if (/^(speaker|file):\/\/[^/]/.test(value)) {
    if (role !== 'reference_audio' || !/^(speaker|file):\/\/[\w.-]+$/.test(value))
      invalid('只有参考音频可使用 speaker:// 或 file:// 音色 ID')
    return value
  }
  if (/^data:/i.test(value)) {
    if (kind === 'video') invalid('视频不能使用 Data URI，请提供 HTTP(S) 或 tos:// 地址')
    return checkData(value, rule, title, role)
  }
  if (
    /^[a-z][\w+.-]*:/i.test(value) &&
    !value.startsWith('file:///') &&
    !/^[a-z]:[\\/]/i.test(value)
  )
    invalid(`${role} 素材协议不受支持`)
  if (kind === 'video' && !uploadVideo)
    invalid('本地视频需要配置方舟上传器，或直接提供 HTTP(S) 或 tos:// 地址')
  const file = await readFile(ctx, { kind, assetId: value })
  if (!file.data.length) invalid(`${role} 不能是空文件`)
  const [problem] = mediaRequirementProblems(
    rule,
    { ...file, size: file.data.length },
    { title, label: role, strict: Boolean(ctx.files) },
  )
  if (problem) invalid(problem)
  if (kind === 'video') {
    const url = await uploadVideo!(ctx, file)
    if (!remote(url, true)) invalid('视频上传结果不是 HTTP(S) 或 tos:// 地址')
    return url
  }
  return `data:${dataMime(file.mime.toLowerCase())};base64,${toBase64(file.data)}`
}

export async function audioBody(call: InputContext, model: string, params: Json): Promise<Json> {
  const { prompt, ...options } = params
  checkOptions(call.declaration, prompt, options)
  const {
    reference_audios,
    reference_image,
    reference_video,
    separate_audio,
    dubbing_video,
    ...config
  } = options
  const content: Json[] = []
  if (prompt !== undefined) content.push({ type: 'text', text: prompt })
  const add = async (role: Role, source: unknown) => {
    if (source === undefined) return
    const type =
      role === 'reference_image' ? 'image_url' : role.endsWith('_video') ? 'video_url' : 'audio_url'
    const url = await material(call, String(source), role)
    content.push({ type, role, [type]: { url } })
  }
  // 音频编号取决于顺序，不能按远程/本地来源分组或去重。
  if (Array.isArray(reference_audios)) {
    for (const audio of reference_audios) await add('reference_audio', audio)
  }
  await add('reference_image', reference_image)
  await add('separate_audio', separate_audio)
  await add('reference_video', reference_video)
  await add('dubbing_video', dubbing_video)
  return { model, content, ...config }
}
