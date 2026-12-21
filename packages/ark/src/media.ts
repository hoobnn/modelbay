/**
 * Ark image / video request construction and response parsing, plus the async
 * video task lifecycle (submit → poll → cancel) and the OpenAI-compatible
 * model-list parser. All HTTP goes through `request()` so fixtures can replay it.
 *
 * 上限（张数、参考图数量、分辨率、像素区间、时长、画幅、seed）一律读模型声明
 * （`ModelLimits` / `optionsSchema`），代码里不写型号字面量；声明里没写的项不校验。
 */
import {
  ProviderError,
  fromBase64,
  mediaRequirementProblems,
  toBase64,
  videoReferenceProblem,
  videoReferencePrompt,
  type AdapterContext,
  type AssetRef,
  type CapabilityInput,
  type LoadedFile,
  type ModelLimits,
  type PollResult,
  type ProviderOutput,
  type RemoteModel,
  type SubmitResult,
  type VideoMedia,
} from '@modelbay/core'
import {
  executeImage,
  sizeByArea,
  startVideoTask,
  tierEdge,
  videoReferenceSources,
} from '@modelbay/shared'
import { extraParams } from './chat'
import { hasFiles, imageData, readFile } from './files'
import {
  asJson,
  errorInfo,
  request,
  withRetry,
  type ErrorClassifier,
  type Json,
  type TransportMessages,
} from './http'
import type { ReferenceVideoUploader } from './reference'

export { ratioOf, sizeByArea, tierEdge } from '@modelbay/shared'

/** 产物 URL 允许的下载域名（`*.x` 只匹配子域名，不含根域名）。 */
export const RESULT_HOSTS = ['*.volces.com', '*.byteimg.com', '*.ibytedtos.com', '*.byteicdn.com']

function domainAllowed(allowed: readonly string[], hostname: string): boolean {
  const host = hostname.toLowerCase()
  return allowed.some((entry) =>
    entry.startsWith('*.')
      ? host.endsWith(entry.slice(1)) && host.length > entry.length - 1
      : host === entry,
  )
}

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

const PIXELS = /^([1-9][0-9]*)x([1-9][0-9]*)$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** 单次请求里图片张数的兜底上限（声明里没写 `count` 时）。 */
const DEFAULT_MAX_COUNT = 15
/** 声明里没写 `references` 时，参考图的兜底上限。 */
const DEFAULT_MAX_REFERENCES = 10

interface ImageOptions extends TaskOptions {
  model: string
  input: CapabilityInput<'image.generate'>
  limits: ModelLimits
  defaultResolution: string
  defaultFormat?: unknown
}

/** Submit one Seedream request, including for a batch of related images. */
export async function submitImage(opts: ImageOptions): Promise<SubmitResult> {
  const { model, input, ctx, limits, defaultResolution } = opts
  if (!input.prompt.trim()) invalid('图片提示词不能为空')
  if (input.negativePrompt) invalid('Seedream 不支持独立 negativePrompt，请合并到 prompt')
  if (input.seed !== undefined && limits.seed === false)
    invalid('所选图片模型不支持 seed 参数，请去掉 seed')
  const count = input.count ?? 1
  const maxCount = limits.count?.max ?? DEFAULT_MAX_COUNT
  if (!Number.isInteger(count) || count < 1) invalid(`图片数量必须为 1–${maxCount} 的整数`)
  if (count > maxCount)
    invalid(
      maxCount === 1
        ? '所选模型仅支持单图；多图请选支持组图的模型'
        : `所选模型一次最多生成 ${maxCount} 张`,
    )
  const refs = input.references ?? []
  const maxRefs = limits.references?.max ?? DEFAULT_MAX_REFERENCES
  if (refs.length > maxRefs) invalid(`所选模型最多接受 ${maxRefs} 张参考图`)
  const maxTotal = limits.image?.maxTotalImages ?? DEFAULT_MAX_COUNT
  if (count > 1 && refs.length + count > maxTotal)
    invalid(`所选模型的参考图与生成图片合计最多 ${maxTotal} 张`)

  const { aspectRatio, output_format, ...parameters } = extraParams(input.extra, [
    'aspectRatio',
    'size',
    'watermark',
    'output_format',
    'background',
    'optimize_prompt_options',
  ])
  if (parameters.background === 'transparent' && output_format === 'jpeg')
    invalid('透明图片必须使用 PNG 输出格式')
  // 未选分辨率时使用模型默认档位；固定画幅与显式选择走同一尺寸换算。
  if (parameters.size === undefined && input.width === undefined && input.height === undefined) {
    const resolution = input.resolution ?? defaultResolution
    const edge = tierEdge(resolution)
    // 声明里写了分辨率档位才校验这一项；没写就按声明的默认档位换算。
    if ((limits.resolutions && !limits.resolutions.includes(resolution)) || !edge)
      invalid('所选模型不支持该分辨率')
    const { width, height } = sizeByArea(String(aspectRatio ?? '1:1'), edge * edge)
    // 智能画幅只给档位，比例由模型按提示词决定
    parameters.size = aspectRatio === 'auto' ? resolution : `${width}x${height}`
  }
  if (parameters.size === undefined && (input.width !== undefined || input.height !== undefined)) {
    if (
      !Number.isInteger(input.width) ||
      !Number.isInteger(input.height) ||
      (input.width ?? 0) < 1 ||
      (input.height ?? 0) < 1
    )
      invalid('图片宽高必须同时指定为正整数')
    // 像素与宽高比范围统一在下面按 size 校验
    parameters.size = `${input.width}x${input.height}`
  }
  const sizeRule = limits.image?.size
  if (parameters.size !== undefined && sizeRule) {
    const tiers = sizeRule.tiers ?? limits.resolutions
    const dimensions = typeof parameters.size === 'string' ? PIXELS.exec(parameters.size) : null
    if (dimensions) {
      const width = Number(dimensions[1])
      const height = Number(dimensions[2])
      if (
        width * height < sizeRule.minPixels ||
        width * height > sizeRule.maxPixels ||
        (sizeRule.minRatio !== undefined && width / height < sizeRule.minRatio) ||
        (sizeRule.maxRatio !== undefined && width / height > sizeRule.maxRatio)
      )
        invalid('图片尺寸超出所选模型的像素 / 宽高比范围')
    } else if (tiers && !tiers.includes(String(parameters.size))) invalid('所选模型不支持该 size')
  }
  const references = await Promise.all(refs.map((ref) => imageData(ctx, ref)))
  const { images, usage } = await executeImage(ctx, {
    protocol: 'seedream',
    model,
    baseURL: opts.base,
    signal: ctx.signal,
    prompt: input.prompt,
    count,
    references,
    parameters: { watermark: false, ...parameters, output_format, seed: input.seed },
    post: (body) => submitJson(opts, '/images/generations', body),
  })
  if (!images.length) throw new ProviderError('unknown', '火山方舟响应缺少图片')
  const outputs = images.map((item): ProviderOutput => {
    if (item.error) throw withRetry(errorInfo(item.error, 0, opts.label, [opts.key]), 'POST')
    const format = item.format ?? output_format ?? opts.defaultFormat
    const mime = format === 'png' ? 'image/png' : 'image/jpeg'
    if (item.data === undefined) return remoteFile(item.url, 'image', mime)
    if (item.data instanceof Uint8Array)
      return { type: 'file', kind: 'image', mime, data: item.data }
    const encoded = item.data.replace(/^data:image\/[a-z]+;base64,/, '')
    if (!encoded || !BASE64.test(encoded))
      throw new ProviderError('unknown', '火山方舟返回无效图片 Base64')
    return { type: 'file', kind: 'image', mime, data: fromBase64(encoded) }
  })
  return { state: 'succeeded', outputs, usage: { ...usage, images: outputs.length } }
}

type RemoteFile = Extract<ProviderOutput, { type: 'file' }>

/** Validate a product URL against the download allow-list. */
export function remoteFile(url: unknown, kind: RemoteFile['kind'], mime: string): RemoteFile {
  if (typeof url !== 'string' || !url)
    throw new ProviderError('unknown', '火山方舟响应缺少产物 URL')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new ProviderError('unknown', '火山方舟返回无效产物 URL')
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    !domainAllowed(RESULT_HOSTS, parsed.hostname)
  )
    throw new ProviderError('unknown', '火山方舟产物 URL 超出允许的下载域名')
  return { type: 'file', kind, mime, url }
}

/** Seedream layer-decomposition (cutout) request body. */
export async function cutoutBody(
  model: string,
  input: CapabilityInput<'image.process'>,
  ctx: AdapterContext,
  /** 模型声明的上限；`media.process` 是原图要求 */
  limits: ModelLimits = {},
  title = '当前模型',
): Promise<Json> {
  if (input.operation !== 'cutout') invalid('当前 Seedream 精修仅支持透明图层抠图')
  if (input.image.kind !== 'image') invalid('图层抠图需要图片原图')
  const source: LoadedFile = await readFile(ctx, input.image)
  if (!source.data.length) invalid('图层抠图原图不能是空文件')
  // 原图要求以模型声明为准，宿主在运行前读的是同一份声明；
  // 只有字节没有元数据（MCP 素材库）时不能要求尺寸信息
  const problems = mediaRequirementProblems(
    limits.media?.process,
    { mime: source.mime, size: source.data.length, width: source.width, height: source.height },
    { title, label: '图层抠图原图', strict: hasFiles(ctx) },
  )
  if (problems.length) invalid(problems[0]!)
  return {
    ...extraParams(input.extra, ['size', 'layer_decomposition_options']),
    model,
    image: `data:${source.mime};base64,${toBase64(source.data)}`,
    prompt: input.prompt ?? '',
    layer_decomposition: true,
    output_format: 'png',
    response_format: 'b64_json',
  }
}

/** Parse layer-decomposition results into transparent PNG layers + layer metadata. */
export function parseCutoutResponse(data: Json): SubmitResult {
  if (!Array.isArray(data.data)) throw new ProviderError('unknown', '未返回图层结果')
  const layers = data.data.map(asJson)
  const indices = new Set<number>()
  for (const layer of layers) {
    const index = layer.z_index
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || indices.has(index))
      throw new ProviderError('unknown', '图层顺序信息无效；不会自动重提')
    indices.add(index)
    if (layer.bounding_box !== undefined) {
      const box = asJson(layer.bounding_box)
      for (const coordinates of [box.absolute, box.normalized]) {
        if (
          coordinates !== undefined &&
          (!Array.isArray(coordinates) ||
            coordinates.length !== 4 ||
            coordinates.some((value) => typeof value !== 'number' || !Number.isFinite(value)))
        )
          throw new ProviderError('unknown', '图层边界信息无效；不会自动重提')
      }
    }
  }
  const outputs: ProviderOutput[] = layers
    .filter((layer) => typeof layer.z_index === 'number' && layer.z_index > 0)
    .map((layer) => {
      if (typeof layer.b64_json === 'string') {
        const encoded = layer.b64_json.replace(/^data:image\/png;base64,/, '')
        if (!BASE64.test(encoded) || encoded.length % 4 === 1)
          throw new ProviderError('unknown', '图层图片数据无效')
        return {
          type: 'file',
          kind: 'image' as const,
          mime: 'image/png',
          data: fromBase64(encoded),
          name: typeof layer.name === 'string' ? layer.name + '.png' : '主体图层.png',
        }
      }
      return remoteFile(layer.url, 'image', 'image/png')
    })
  if (!outputs.length)
    throw new ProviderError('unknown', '未返回独立透明图层，请在平台核对结果；不会自动重提')
  outputs.push({
    type: 'json',
    value: {
      layers: layers.map(({ z_index, bounding_box, name, description, text_recognition }) => ({
        z_index,
        bounding_box,
        name,
        description,
        ...(text_recognition === undefined ? {} : { text_recognition }),
      })),
    },
  })
  return { state: 'succeeded', outputs }
}

/** 参考音频的 MIME 在 data URL 里要写成平台认的子类型（只认 wav / mp3）。 */
const AUDIO_FORMAT: Record<string, string> = {
  'audio/x-wav': 'audio/wav',
  'audio/mpeg': 'audio/mp3',
}

const REMOTE_REFERENCE = /^(?:https?|asset):\/\//i

/**
 * 只有 `ctx.assets`（没有时长 / 编码元数据）时的参考素材编码：
 * 图片与音频走 data URL，视频先交给注入的上传实现换成限时地址。
 * 有 `ctx.files` 时不走这里，改用与宿主一致的完整素材校验（`videoReferenceSources`）。
 */
async function assetReferences(
  ctx: AdapterContext,
  refs: AssetRef[],
  uploadVideo: ReferenceVideoUploader | undefined,
) {
  const sources: Awaited<ReturnType<typeof videoReferenceSources>> = []
  for (const ref of refs) {
    const { kind, assetId } = ref
    if (REMOTE_REFERENCE.test(assetId) && (kind === 'video' || kind === 'audio')) {
      sources.push({ kind, url: assetId })
    } else if (kind === 'video') {
      if (!uploadVideo)
        invalid(
          '火山方舟参考视频需要上传到对象存储：请从 modelbay/ark/node 引入 uploadReferenceVideo，' +
            '再用 createArkAdapter(models, { uploadVideo: uploadReferenceVideo }) 注入',
        )
      const file = await readFile(ctx, ref)
      if (!file.data.length) invalid('参考视频不能是空文件')
      const url = await uploadVideo(ctx, { data: file.data, mime: file.mime || 'video/mp4' })
      sources.push({ kind, url })
    } else if (kind === 'audio') {
      const file = await readFile(ctx, ref)
      const mime = file.mime.toLowerCase()
      sources.push({
        kind,
        url: `data:${AUDIO_FORMAT[mime] ?? mime};base64,${toBase64(file.data)}`,
      })
    } else {
      sources.push({ kind: 'image', url: await imageData(ctx, ref) })
    }
  }
  return sources
}

/** 方舟视频任务的 `extra` 白名单（`generate_audio` 是 MCP `generate_video` 的 audio 参数）。 */
const VIDEO_EXTRA = [
  'generate_audio',
  'watermark',
  'return_last_frame',
  'service_tier',
  'execution_expires_after',
  'draft',
  'output_format',
  'omni_reference_task_type',
]

const TASK_TYPES = ['auto', 'reference', 'edit', 'extend']

interface VideoOptions extends TaskOptions {
  /** 请求体里的模型名 */
  model: string
  input: CapabilityInput<'video.generate'>
  defaultResolution: string
  /** 模型声明的上限（`duration` / `resolutions` / `aspectRatios` / `referenceMedia` / `media` 等） */
  limits: ModelLimits
  /** 模型声明的专属参数 schema；用它判断是否支持参考任务类型 / 草稿 */
  optionsSchema?: Record<string, unknown>
  /** 模型显示名，素材校验文案里用 */
  title?: string
  /** 参考视频上传实现（Node 子路径注入）；缺视频参考时不需要。 */
  uploadVideo?: ReferenceVideoUploader
}

function optionNames(schema: Record<string, unknown> | undefined): Set<string> {
  return new Set(Object.keys(asJson(schema?.properties)))
}

/** Validate and resolve all media before starting a Seedance task. */
export async function submitVideo(opts: VideoOptions): Promise<SubmitResult> {
  const { plane, model, input, ctx, limits } = opts
  const title = opts.title ?? '当前模型'
  const options = optionNames(opts.optionsSchema)
  const prompt = input.prompt ?? ''
  if (typeof prompt !== 'string') invalid('视频提示词须为文本')
  if (!prompt.trim() && !input.firstFrame && !input.references?.length)
    invalid('视频需要提示词、首帧或参考素材')
  if (input.lastFrame && !input.firstFrame) invalid('尾帧需要同时提供首帧')
  if ((input.firstFrame || input.lastFrame) && input.references?.length)
    invalid('首尾帧与参考图不能混用')
  const { adaptive_duration, ...extra } = input.extra ?? {}
  if (adaptive_duration !== undefined && typeof adaptive_duration !== 'boolean')
    invalid('自动时长必须为布尔值')
  const { generate_audio, ...parameters } = extraParams(extra, VIDEO_EXTRA)
  const resolution = input.resolution ?? opts.defaultResolution
  let ratio =
    input.aspectRatio === 'auto'
      ? 'adaptive'
      : (input.aspectRatio ?? (input.firstFrame ? 'adaptive' : '16:9'))
  let duration = input.duration
  const range = typeof limits.duration === 'object' ? limits.duration : undefined
  // 声明了参考任务类型的模型：首帧与编辑 / 延长任务统一保持输入比例
  const omni = options.has('omni_reference_task_type')
  const taskType = input.extra?.omni_reference_task_type
  if (taskType !== undefined && (!omni || !TASK_TYPES.includes(String(taskType))))
    invalid('参考任务类型仅支持声明了该选项的模型（auto / reference / edit / extend）')
  if (taskType && !input.references?.length) invalid('参考任务类型需要使用多模态参考模式')
  if (taskType === 'edit' || taskType === 'extend') {
    if (!input.references?.some((ref) => ref.kind === 'video'))
      invalid('编辑或延长任务需要参考视频')
    ratio = 'adaptive'
  }

  if (input.seed !== undefined && limits.seed === false)
    invalid(`${title} 不支持 seed 参数，请去掉 seed`)
  if (input.duration !== undefined) {
    if (
      !Number.isInteger(input.duration) ||
      (range && input.duration !== -1 && (input.duration < range.min || input.duration > range.max))
    )
      invalid(
        range
          ? `${title} 时长必须为 -1 或 ${range.min}–${range.max} 的整数秒`
          : `${title} 时长必须为整数秒`,
      )
  }
  if (taskType === 'edit' || (range && adaptive_duration === true)) duration = -1
  if (limits.aspectRatios) {
    const ratios = limits.aspectRatios.map((value) => (value === 'auto' ? 'adaptive' : value))
    if (!ratios.includes(ratio)) invalid(`${title} 不支持该宽高比`)
  }
  if (omni && input.firstFrame) ratio = 'adaptive'
  if (limits.resolutions && !limits.resolutions.includes(resolution))
    invalid(`${title} 不支持该分辨率`)
  if (parameters.draft && plane === 'plan') invalid('Agent Plan 不支持 Seedance 草稿模式')
  if (parameters.draft && (!options.has('draft') || resolution !== '480p'))
    invalid('draft 仅支持声明了草稿模式的模型的 480p 输出')
  // 输出格式以模型声明为准，宿主在运行前读的是同一份声明
  if (
    parameters.output_format !== undefined &&
    (!['mp4', 'mov'].includes(String(parameters.output_format)) ||
      (limits.outputFormats && !limits.outputFormats.includes(String(parameters.output_format))))
  )
    invalid(`${title} 不支持该 output_format`)
  const counts = { image: 0, video: 0, audio: 0 }
  for (const ref of input.references ?? [])
    if (ref.kind === 'image' || ref.kind === 'video' || ref.kind === 'audio') counts[ref.kind]++
  // URL 与 asset:// 不经过 videoReferenceSources 的文件校验，仍须在读取素材或提交前检查数量。
  if (!hasFiles(ctx) && input.references?.length) {
    const media = limits.referenceMedia
    const maxima = { image: limits.references?.max, video: media?.video, audio: media?.audio }
    const labels = { image: '图片', video: '视频', audio: '音频' }
    for (const kind of ['image', 'video', 'audio'] as const) {
      const max = maxima[kind]
      if (max !== undefined && counts[kind] > max)
        invalid(`${title} 的参考${labels[kind]}数量超过上限 ${max}`)
    }
    if (media?.audioOnly === false && counts.audio && !counts.image && !counts.video)
      invalid('当前模型的音频参考需要搭配图片或视频')
  }
  const referenceProblem = videoReferenceProblem(prompt, counts, 'ark-video')
  if (referenceProblem) invalid(referenceProblem)

  const resolvedMedia: VideoMedia[] = []
  for (const [ref, frameType] of [
    [input.firstFrame, 'first_frame'],
    [input.lastFrame, 'last_frame'],
  ] as const) {
    if (ref) resolvedMedia.push({ type: frameType, url: await imageData(ctx, ref) })
  }
  if (input.references?.length) {
    const media = limits.referenceMedia
    if (!media && input.references.some((ref) => ref.kind !== 'image'))
      invalid('当前模型不支持视频或音频参考')
    const upload = opts.uploadVideo
    const sources = hasFiles(ctx)
      ? await videoReferenceSources(input.references, ctx, {
          image: limits.references?.max ?? 9,
          video: media?.video ?? 0,
          audio: media?.audio ?? 0,
          allowAudioOnly: media?.audioOnly === true,
          platform: 'ark',
          requirements: limits.media,
          title,
          ...(taskType === 'edit' ? { videoTask: 'edit' } : {}),
          ...(upload
            ? { uploadVideo: (_ref: AssetRef, file: LoadedFile) => upload(ctx, file) }
            : {}),
        })
      : await assetReferences(ctx, input.references, upload)
    for (const { kind, url } of sources) resolvedMedia.push({ type: `reference_${kind}`, url })
  }
  return startVideoTask(
    ctx,
    {
      protocol: 'seedance',
      model,
      baseURL: opts.base,
      signal: ctx.signal,
      prompt: prompt.trim() ? videoReferencePrompt(prompt, 'ark') : undefined,
      resolution,
      aspectRatio: ratio,
      duration,
      seed: input.seed,
      audio: input.audio ?? (typeof generate_audio === 'boolean' ? generate_audio : undefined),
      media: resolvedMedia,
      parameters,
      post: (body) => submitJson(opts, '/contents/generations/tasks', body),
    },
    5000,
  )
}

export interface TaskOptions {
  ctx: AdapterContext
  plane: 'api' | 'plan'
  base: string
  key: string
  label: string
  messages: TransportMessages
  classify?: ErrorClassifier
}

function taskHeaders(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

function submitJson(opts: TaskOptions, path: string, body: string) {
  return request({
    ctx: opts.ctx,
    url: opts.base + path,
    method: 'POST',
    headers: taskHeaders(opts.key),
    body,
    label: opts.label,
    messages: opts.messages,
    secrets: [opts.key],
    classify: opts.classify,
  })
}

function taskPath(remoteId: string): string {
  return `/contents/generations/tasks/${encodeURIComponent(remoteId)}`
}

/** Parse a video task status into a normalized poll result. */
export function parseTaskStatus(
  data: Json,
  opts: { key?: string; label?: string } = {},
): PollResult {
  if (data.status === 'succeeded') {
    const content = asJson(data.content)
    const mov = data.output_format === 'mov'
    const outputs: ProviderOutput[] = [
      remoteFile(content.video_url, 'video', mov ? 'video/quicktime' : 'video/mp4'),
    ]
    if (typeof content.last_frame_url === 'string' && content.last_frame_url)
      outputs.push(remoteFile(content.last_frame_url, 'image', 'image/jpeg'))
    return {
      state: 'succeeded',
      outputs,
      usage: {
        ...(typeof data.duration === 'number' ? { seconds: data.duration as number } : {}),
        ...(typeof asJson(data.usage).completion_tokens === 'number'
          ? { outputTokens: asJson(data.usage).completion_tokens as number }
          : {}),
      },
    }
  }
  if (['failed', 'cancelled', 'expired'].includes(String(data.status))) {
    // 与提交失败同一套归类（quota / auth / content_policy ...），任务级失败不可重试
    const error = errorInfo(
      data.error ?? { code: data.status, message: `火山方舟视频任务 ${String(data.status)}` },
      0,
      opts.label ?? '火山方舟',
      [opts.key],
    )
    return {
      state: 'failed',
      error: { code: error.code, message: error.message, retryable: false },
    }
  }
  if (data.status !== 'queued' && data.status !== 'running')
    throw new ProviderError('unknown', '火山方舟返回未知任务状态')
  return {
    state: 'pending',
    pollAfterMs: 5000,
    remote: data.status === 'queued' ? 'queued' : 'running',
  }
}

/** Poll a video task by remote id. */
export async function pollVideo(remoteId: string, opts: TaskOptions): Promise<PollResult> {
  const data = await request({
    ctx: opts.ctx,
    url: `${opts.base}${taskPath(remoteId)}`,
    method: 'GET',
    headers: taskHeaders(opts.key),
    label: opts.label,
    messages: opts.messages,
    secrets: [opts.key],
    classify: opts.classify,
    toleratedStatuses: ['failed', 'cancelled', 'expired'],
    // 可重试的轮询失败最多再试 1 次，其余交给宿主的轮询退避
    retries: 1,
  })
  return parseTaskStatus(data, { key: opts.key, label: opts.label })
}

/** Cancel a queued video task; running tasks cannot be cancelled. */
export async function cancelVideo(remoteId: string, opts: TaskOptions): Promise<void> {
  const data = await request({
    ctx: opts.ctx,
    url: `${opts.base}${taskPath(remoteId)}`,
    method: 'GET',
    headers: taskHeaders(opts.key),
    label: opts.label,
    messages: opts.messages,
    secrets: [opts.key],
    classify: opts.classify,
    toleratedStatuses: ['failed', 'cancelled', 'expired'],
    retries: 0,
  })
  if (data.status === 'queued') {
    await request({
      ctx: opts.ctx,
      url: `${opts.base}${taskPath(remoteId)}`,
      method: 'DELETE',
      headers: taskHeaders(opts.key),
      label: opts.label,
      messages: opts.messages,
      secrets: [opts.key],
      classify: opts.classify,
      retries: 0,
    })
    return
  }
  if (data.status === 'running')
    throw new ProviderError('invalid_input', '火山方舟不支持取消已经运行的视频任务')
  if (!['succeeded', 'failed', 'cancelled', 'expired'].includes(String(data.status)))
    throw new ProviderError('unknown', '火山方舟返回未知任务状态，未执行取消')
}

/** OpenAI-compatible model list: `{ data: [{ id, owned_by?, created? }] }`. */
export function openAiModelList(value: unknown): RemoteModel[] {
  const items = asJson(value).data
  if (!Array.isArray(items)) throw new ProviderError('unknown', '模型列表响应缺少 data 数组')
  return items.flatMap((item) => {
    const entry = asJson(item)
    if (typeof entry.id !== 'string' || !entry.id) return []
    return [
      {
        id: entry.id,
        ...(typeof entry.owned_by === 'string' && entry.owned_by
          ? { ownedBy: entry.owned_by }
          : {}),
        ...(typeof entry.created === 'number' ? { created: entry.created } : {}),
      },
    ]
  })
}
