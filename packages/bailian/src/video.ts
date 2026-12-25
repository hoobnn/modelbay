/** 视频生成：按声明核对输入、准备素材，再提交异步任务。 */
import {
  mediaBatchProblems,
  mediaRequirementProblems,
  ProviderError,
  toBase64,
  toModelInfo,
  videoReferencePrompt,
  type AdapterContext,
  type AdapterRequest,
  type AssetRef,
  type CapabilityInput,
  type LoadedFile,
  type SubmitResult,
  type VideoMedia,
  type VideoExecution,
} from '@modelbay/core'
import { startVideoTask, optionKeys, pickOptions } from '@modelbay/shared'
import { asJson, baseUrl, pollAfter, readAsset, requestJson, type Json } from './http'
import { passthroughParameters } from './mcp/arguments'
import { directMedia, uploadAsset, type Resolved } from './media'
import { VIDEO_SYNTHESIS_PATH } from './native'
import { optionsProblem } from './options'
import {
  checkResaleVideo,
  resaleTaskId,
  resaleVideo,
  resaleVideoBody,
  type ResaleVideoInput,
} from './resale'

const VIDEO_MODE_TEXT = {
  text: '文生视频',
  image: '首帧生视频',
  lastFrame: '尾帧生视频',
  frames: '首尾帧生视频',
  reference: '参考生视频',
} as const

/** 提示词里参考素材的编号写法：HappyHorse 写「[Image N]」，万相写「图N」。 */
function videoPromptStyle(model: string): 'bailian' | 'happyhorse' {
  return model.startsWith('happyhorse-') ? 'happyhorse' : 'bailian'
}

export async function generateVideo(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'video.generate'>
  if (resolved.declaration.native?.includes('edit-video'))
    throw new ProviderError(
      'invalid_input',
      `${model} 是视频编辑模型，请求体与 video.generate 不同；请用 native 操作 edit-video（MCP 工具 edit_video）`,
    )
  const spec = toModelInfo(resolved.declaration, resolved.channel)
  const limits = spec.limits ?? {}
  const title = spec.title
  const references = input.references ?? []
  const happywan = resolved.channel.protocol === 'happywan'
  const resale = resaleVideo(resolved.channel.protocol)
  const prompt = input.prompt ?? ''
  if (limits.promptMaxLength !== undefined && Array.from(prompt).length > limits.promptMaxLength)
    throw new ProviderError('invalid_input', `${title} 提示词最多 ${limits.promptMaxLength} 个字符`)
  const draft = Boolean(pickOptions(spec.optionsSchema, input.extra ?? {}).draft_id)
  if (
    draft &&
    (prompt.trim() ||
      input.firstFrame ||
      input.lastFrame ||
      references.length ||
      input.duration !== undefined ||
      input.aspectRatio !== undefined ||
      (input.resolution !== undefined && input.resolution !== limits.defaultResolution))
  )
    throw new ProviderError(
      'invalid_input',
      `${title} 样片转正片固定输出 ${limits.defaultResolution}，提示词、素材、时长和画幅沿用样片，不能再传`,
    )
  if (!draft && !prompt.trim() && !input.firstFrame && !input.lastFrame && !references.length)
    throw new ProviderError('invalid_input', '视频需要提示词或参考素材')
  if (resale && !prompt.trim() && !limits.optionalVideoPrompt)
    throw new ProviderError('invalid_input', `${title} 需要提示词`)
  if (input.lastFrame && !input.firstFrame && !limits.videoModes?.includes('lastFrame'))
    throw new ProviderError('invalid_input', '尾帧须与首帧一起填写')
  if ((input.firstFrame || input.lastFrame) && references.length)
    throw new ProviderError('invalid_input', '首尾帧不能与参考素材混用')
  const mode = input.lastFrame
    ? input.firstFrame
      ? 'frames'
      : 'lastFrame'
    : input.firstFrame
      ? 'image'
      : references.length
        ? 'reference'
        : 'text'
  if (limits.videoModes && !limits.videoModes.includes(mode))
    throw new ProviderError('invalid_input', `${title} 不支持${VIDEO_MODE_TEXT[mode]}`)
  if (
    (input.firstFrame && input.firstFrame.kind !== 'image') ||
    (input.lastFrame && input.lastFrame.kind !== 'image')
  )
    throw new ProviderError('invalid_input', '首尾帧须为图片资产')
  const duration = limits.duration || undefined
  const adaptiveDuration = duration?.adaptive
  if (
    input.duration !== undefined &&
    input.duration !== adaptiveDuration &&
    (!Number.isInteger(input.duration) ||
      (duration && (input.duration < duration.min || input.duration > duration.max)))
  )
    throw new ProviderError(
      'invalid_input',
      `${title} 时长须为${adaptiveDuration !== undefined ? ` ${adaptiveDuration} 或` : ''} ${duration?.min}–${duration?.max} 秒整数`,
    )
  // 参考图数量取声明的 references，视频 / 音频取 referenceMedia；没声明 referenceMedia 表示只收图片
  for (const [kind, max] of [
    ['image', limits.references?.max],
    ['audio', limits.referenceMedia?.audio ?? 0],
    ['video', limits.referenceMedia?.video ?? 0],
  ] as const) {
    const count = references.filter((ref) => ref.kind === kind).length
    if (max !== undefined && count > max)
      throw new ProviderError(
        'invalid_input',
        max === 0 ? `${title} 不支持 ${kind} 参考` : `${title} 的 ${kind} 参考最多 ${max} 个`,
      )
  }
  const resolution = input.resolution ?? limits.defaultResolution ?? '720P'
  // 没声明画幅的模型（如 HappyHorse 图生视频）由首帧决定宽高比，不发 ratio
  const ratio = !limits.aspectRatios
    ? undefined
    : input.aspectRatio === 'auto'
      ? 'adaptive'
      : (input.aspectRatio ??
        (happywan || (resale && limits.aspectRatios.includes('auto')) ? undefined : '16:9'))
  if (limits.resolutions && !limits.resolutions.includes(resolution))
    throw new ProviderError('invalid_input', `${title} 不支持分辨率 ${resolution}`)
  if (
    ratio &&
    !limits.aspectRatios!.includes(ratio) &&
    (ratio !== 'adaptive' || (resale && !limits.aspectRatios!.includes('auto')))
  )
    throw new ProviderError('invalid_input', `${title} 不支持画幅 ${input.aspectRatio}`)
  if (optionsProblem(spec.optionsSchema, input.extra ?? {}))
    throw new ProviderError('invalid_input', `${title} 专属参数无效`)
  // 有专属参数声明的模型只收声明内的键；没有声明的模型原样收下，但不能覆盖通用参数
  const optionNames = optionKeys(spec.optionsSchema)
  const picked = Object.fromEntries(
    Object.entries(input.extra ?? {}).filter(
      ([key]) => !spec.optionsSchema || optionNames.includes(key),
    ),
  ) as Json
  const { adaptive_duration: adaptive, ...extra } = picked
  const task = extra.reference_task_type
  if (
    input.extra?.reference_task_type !== undefined &&
    input.extra.reference_task_type !== 'auto' &&
    !happywan &&
    !(resale && optionNames.includes('reference_task_type'))
  )
    throw new ProviderError('invalid_input', `${title} 不支持 reference_task_type`)
  if (limits.seed === false && input.seed !== undefined)
    throw new ProviderError('invalid_input', `${title} 不支持 seed`)
  if (happywan) {
    // 2026-12-22 核对 API 参考：HDR 只用于 4K，4K 只输出 mp4
    if (extra.dynamic_range === 'hdr' && resolution !== '4K')
      throw new ProviderError('invalid_input', `${title} 的 HDR 只支持 4K 分辨率`)
    if (resolution === '4K' && extra.output_format === 'mov')
      throw new ProviderError('invalid_input', `${title} 的 4K 视频只支持 mp4 格式`)
    if (task && task !== 'auto' && !references.length)
      throw new ProviderError('invalid_input', '文生视频或首尾帧模式只能用 auto')
    if (task === 'edit' || task === 'extend') {
      if (ratio && ratio !== 'adaptive')
        throw new ProviderError('invalid_input', '视频编辑和延长要求自适应画幅')
      if (!references.some((item) => item.kind === 'video'))
        throw new ProviderError('invalid_input', '视频编辑和延长需要参考视频')
      if (task === 'extend' && references.some((item) => item.kind !== 'video'))
        throw new ProviderError('invalid_input', '视频延长只能使用参考视频')
      if (task === 'edit' && input.duration !== undefined && input.duration !== adaptiveDuration)
        throw new ProviderError('invalid_input', '视频编辑时长由参考视频决定')
    }
  }
  const resaleInput: ResaleVideoInput = {
    title,
    prompt,
    resolution,
    ratio,
    duration:
      adaptive === true && adaptiveDuration !== undefined
        ? adaptiveDuration
        : (input.duration ?? duration?.default),
    adaptiveDuration,
    audio: limits.audio === false ? undefined : (input.audio ?? true),
    seed: input.seed,
    references,
    mode,
    extra,
    passthrough: passthroughParameters(input),
  }
  if (resale) checkResaleVideo(resale, resaleInput)
  const sources = new Map<string, LoadedFile>()
  for (const ref of references) {
    if (ref.kind !== 'image' && ref.kind !== 'audio' && ref.kind !== 'video')
      throw new ProviderError('invalid_input', '视频参考素材须为图片、音频或视频')
    if (!directMedia(ref, resolved)) sources.set(ref.assetId, await readAsset(ctx, ref))
  }
  for (const kind of ['image', 'video', 'audio'] as const) {
    const samples = (input.references ?? [])
      .filter((ref) => ref.kind === kind && sources.has(ref.assetId))
      .map((ref) => {
        const source = sources.get(ref.assetId)
        return {
          sample: {
            mime: source?.mime,
            size: source?.data.length,
            duration: source?.duration,
            width: source?.width,
            height: source?.height,
          },
        }
      })
    const problems = mediaBatchProblems({
      requirement: limits.media?.[kind],
      samples,
      title: spec.title,
      label: kind === 'video' ? '参考视频' : kind === 'audio' ? '参考音频' : '参考图片',
      // 宿主给出媒体元数据（files）时缺项也拒绝
      strict: Boolean(ctx.files),
      // 自适应时长由模型决定输出时长，这时不与输出时长相加
      ...(kind === 'video'
        ? {
            outputDuration: input.duration,
            outputDurationByModel:
              adaptive === true ||
              (adaptiveDuration !== undefined && input.duration === adaptiveDuration),
          }
        : {}),
    })
    if (problems.length) throw new ProviderError('invalid_input', problems[0]!)
  }
  async function mediaUrl(ref: AssetRef) {
    const direct = directMedia(ref, resolved)
    if (direct) return direct
    const source = sources.get(ref.assetId) ?? (await readAsset(ctx, ref))
    if (resolved.directMedia && (ref.kind === 'image' || (happywan && ref.kind === 'audio'))) {
      if (!sources.has(ref.assetId)) {
        const problems = mediaRequirementProblems(
          limits.media?.image,
          {
            mime: source.mime,
            size: source.data.length,
            width: source.width,
            height: source.height,
          },
          { title, label: '首尾帧', strict: Boolean(ctx.files) },
        )
        if (problems.length) throw new ProviderError('invalid_input', problems[0]!)
      }
      if (!source.data.length || !source.mime?.startsWith(`${ref.kind}/`))
        throw new ProviderError('invalid_input', '参考素材为空或类型不符')
      return `data:${source.mime};base64,${toBase64(source.data)}`
    }
    return uploadAsset(
      ctx,
      ref,
      model,
      undefined,
      source,
      ref.kind === 'file' ? undefined : limits.media?.[ref.kind]?.maxMB,
    )
  }
  // 素材已经检查过，一起上传；顺序决定提示词里的编号，不能变
  const media: VideoMedia[] = await Promise.all(
    [
      ...(input.firstFrame ? [{ type: 'first_frame' as const, ref: input.firstFrame }] : []),
      ...(input.lastFrame ? [{ type: 'last_frame' as const, ref: input.lastFrame }] : []),
      ...references.map((ref) => ({ type: `reference_${ref.kind}` as VideoMedia['type'], ref })),
    ].map(async ({ type, ref }) => ({ type, url: await mediaUrl(ref) })),
  )
  const text =
    limits.optionalVideoPrompt && !prompt.trim()
      ? undefined
      : videoReferencePrompt(prompt, videoPromptStyle(model))
  const seconds =
    (adaptive === true || task === 'edit') && adaptiveDuration !== undefined
      ? adaptiveDuration
      : input.duration
  const audio = limits.audio === false ? undefined : (input.audio ?? true)
  const params = { ...passthroughParameters(input), ...extra }
  const transport = {
    asyncTask: true,
    oss: media.some((item) => item.url.startsWith('oss://')),
  }

  return startVideoTask(
    ctx,
    {
      protocol: 'wan',
      model,
      baseURL: baseUrl(ctx),
      signal: ctx.signal,
      prompt: text,
      resolution,
      aspectRatio: ratio,
      duration: resale ? resaleInput.duration : seconds,
      audio,
      seed: input.seed,
      media,
      parameters: params,
      post: (body) => requestJson(ctx, VIDEO_SYNTHESIS_PATH, body, transport),
    },
    pollAfter(ctx),
    // 转售模型的请求体由各家协议决定，SDK 不认识这些型号
    resale
      ? async ({ post }) =>
          resaleTaskId(
            await post(JSON.stringify({ model, ...resaleVideoBody(resale, resaleInput, media) })),
          )
      : startNativeVideo,
  )
}

// HappyHorse 等目录外协议和厂商新增 parameters 保留百炼原生请求。
async function startNativeVideo(request: VideoExecution): Promise<string> {
  const { model, prompt, media, parameters, resolution, aspectRatio, audio, duration, seed } =
    request
  const data = await request.post(
    JSON.stringify({
      model,
      input: { prompt, media: media.length ? media : undefined },
      parameters: {
        watermark: false,
        ...parameters,
        resolution,
        ratio: aspectRatio,
        audio,
        duration,
        seed,
      },
    }),
  )
  const taskId = asJson(data.output).task_id
  if (typeof taskId !== 'string' || !taskId)
    throw new ProviderError('unknown', '百炼未返回 task_id；请勿重新提交任务', {
      outcome: 'unknown',
    })
  return taskId
}
