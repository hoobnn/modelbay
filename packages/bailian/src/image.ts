/** 图片生成、局部重绘与精修。 */
import {
  imageModelProblem,
  mediaRequirementProblems,
  ProviderError,
  toModelInfo,
  type AdapterContext,
  type AdapterRequest,
  type CapabilityInput,
  type SubmitResult,
} from '@modelbay/core'
import { sizeByArea, tierEdge, optionKeys } from '@modelbay/shared'
import { asJson, pollAfter, readAsset, requestJson, type Json } from './http'
import type { ImageEditPreparer, ImageProcessPreparer } from './image-edit'
import { directMedia, inlineImage, modelLimits, uploadAsset, type Resolved } from './media'
import { passthroughParameters } from './mcp/arguments'
import { generateResaleImage, resaleImage } from './resale'
import { optionsProblem } from './options'
import { fileOutput } from './tasks'
import { choiceContents, parseUsage } from './tts'

const GENERATION = '/api/v1/services/aigc/multimodal-generation/generation'
/** 万相图像编辑 / 精修（异步任务，素材走临时 OSS）。 */
export const IMAGE_EDIT_PATH = '/api/v1/services/aigc/image2image/image-synthesis'

/** 精修各边的说法 */
const EXPANSION_LABELS = { top: '向上', bottom: '向下', left: '向左', right: '向右' } as const

/** 万相图像编辑 / 精修都是异步任务：提交后拿 task_id 去轮询。 */
async function submitImageTask(ctx: AdapterContext, body: Json): Promise<SubmitResult> {
  const data = await requestJson(ctx, IMAGE_EDIT_PATH, body, { asyncTask: true, oss: true })
  const taskId = asJson(data.output).task_id
  if (typeof taskId !== 'string' || !taskId)
    throw new ProviderError('unknown', '百炼未返回 task_id；请勿重新提交任务')
  return { state: 'pending', remoteId: taskId, pollAfterMs: pollAfter(ctx) }
}

/**
 * 精修的默认请求体构造（不需要 sharp）：上传原图 → 拼请求体。
 * AI 放大走 `super_resolution`，扩图走 `expand`，同一个 image-synthesis 端点。
 */
export const prepareProcessRequest: ImageProcessPreparer = async (ctx, opts) => {
  const baseImageUrl = await uploadAsset(ctx, opts.image, opts.model, undefined, opts.source)
  const parameters: Json = { n: 1, ...opts.extra }
  if (opts.operation === 'upscale') {
    if (opts.scale === undefined) throw new ProviderError('invalid_input', '缺少 AI 放大倍数')
    parameters.upscale_factor = opts.scale
  } else {
    const expansion = opts.expansion
    if (!expansion) throw new ProviderError('invalid_input', '缺少扩图比例')
    parameters.top_scale = expansion.top
    parameters.bottom_scale = expansion.bottom
    parameters.left_scale = expansion.left
    parameters.right_scale = expansion.right
  }
  return {
    model: opts.model,
    input: {
      function: opts.operation === 'upscale' ? 'super_resolution' : 'expand',
      prompt: opts.prompt ?? '',
      base_image_url: baseImageUrl,
    },
    parameters,
  }
}

/** 图片：aspectRatio 换算成官方 size，组合与种子在联网前按声明预检。 */
async function generateNativeImage(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'image.generate'>
  if (!input.prompt.trim()) throw new ProviderError('invalid_input', '图片提示词不能为空')
  const spec = toModelInfo(resolved.declaration, resolved.channel)
  const qwen = model.startsWith('qwen-image-')
  if ((input.width === undefined) !== (input.height === undefined))
    throw new ProviderError('invalid_input', '图片宽高须一起填写')
  if (optionsProblem(spec.optionsSchema, input.extra ?? {}))
    throw new ProviderError('invalid_input', '百炼图片专属参数无效')
  const allowed = new Set([
    'size',
    'n',
    'seed',
    'watermark',
    'negative_prompt',
    'prompt_extend',
    ...optionKeys(spec.optionsSchema),
  ])
  const extra = Object.fromEntries(
    Object.entries(input.extra ?? {}).filter(([k]) => allowed.has(k)),
  ) as Json
  const n = (input.count ?? extra.n ?? 1) as number
  const refs = input.references?.length ?? 0
  if (!qwen && input.prompt.length > (spec.limits?.promptMaxLength ?? 5000))
    throw new ProviderError('invalid_input', '万相图片提示词最多 5000 字符')
  const aspect = typeof input.extra?.aspectRatio === 'string' ? input.extra.aspectRatio : '16:9'
  const combination = imageModelProblem(
    spec,
    {
      count: n,
      resolution: input.resolution,
      aspectRatio: aspect,
      // 预检与提交用同一个最终 seed：顶层优先，没填才看专属参数
      seed: input.seed ?? extra.seed,
      negativePrompt: input.negativePrompt,
      options: {
        ...extra,
        ...(input.width !== undefined && !extra.size
          ? { size: `${input.width}*${input.height}` }
          : {}),
      },
    },
    refs,
  )
  if (combination) throw new ProviderError('invalid_input', combination)
  let size = (extra.size ||
    (input.width !== undefined ? `${input.width}*${input.height}` : undefined)) as
    | string
    | undefined
  if (size === '1K' || size === '2K' || size === '4K') {
    if (qwen) throw new ProviderError('invalid_input', 'Qwen 原生 size 需要像素尺寸，不接受 K 档位')
    if (
      !spec.limits?.resolutions?.includes(size) ||
      (size === '4K' && (refs || extra.enable_sequential === true))
    )
      throw new ProviderError('invalid_input', '万相当前模式不支持该分辨率')
  } else if (!size && input.resolution) {
    const edge = tierEdge(input.resolution)
    if (!edge || !spec.limits?.resolutions?.includes(input.resolution))
      throw new ProviderError('invalid_input', '所选百炼图片模型不支持该分辨率')
    if (aspect === 'auto' && !qwen) size = input.resolution
    else {
      const { width, height } = sizeByArea(aspect, edge * edge)
      size = `${width}*${height}`
    }
  } else if (!size && aspect !== 'auto') {
    const ratios: Record<string, string> = {
      '16:9': '1664*936',
      '9:16': '936*1664',
      '1:1': '1024*1024',
      '4:3': '1536*1152',
      '3:4': '1152*1536',
      '21:9': '1904*816',
      '3:2': '1536*1024',
      '2:3': '1024*1536',
    }
    size = ratios[aspect]
  }
  const issue = imageModelProblem(
    spec,
    {
      count: n,
      resolution: input.resolution,
      aspectRatio: aspect,
      seed: input.seed ?? extra.seed,
      options: { ...extra, size },
    },
    refs,
  )
  if (issue) throw new ProviderError('invalid_input', issue)
  // DashScope 的智能尺寸通过省略 size 表达；Qwen 不接受 K 字符串。
  if (extra.size && size !== 'auto' && !/^(?:1K|2K|4K|[1-9]\d*[x*][1-9]\d*)$/.test(String(size)))
    throw new ProviderError('invalid_input', '自定义尺寸格式无效')
  if (typeof size === 'string') size = size.replace('x', '*')
  if (size === 'auto') size = undefined
  // 种子范围以模型声明为准
  const seed = input.seed ?? (extra.seed as number | undefined)
  if (seed !== undefined) {
    const range = typeof spec.limits?.seed === 'object' ? spec.limits.seed : undefined
    if (!range) throw new ProviderError('invalid_input', '所选百炼图片模型不支持 seed')
    if (!Number.isInteger(seed) || Number(seed) < range.min || Number(seed) > range.max)
      throw new ProviderError(
        'invalid_input',
        `百炼图片 seed 须为 ${range.min}–${range.max} 的整数`,
      )
  }
  const images = await Promise.all(
    (input.references ?? []).map(
      async (ref) => directMedia(ref, resolved) ?? inlineImage(ctx, ref),
    ),
  )
  const content: Json[] = [{ text: input.prompt }, ...images.map((image) => ({ image }))]
  const data = await requestJson(ctx, GENERATION, {
    model,
    input: { messages: [{ role: 'user', content }] },
    parameters: {
      watermark: false,
      ...passthroughParameters(input),
      ...extra,
      size,
      n,
      ...(seed !== undefined ? { seed } : {}),
      ...(input.negativePrompt ? { negative_prompt: input.negativePrompt } : {}),
    },
  })
  const urls = choiceContents(data)
    .filter((part) => part.image)
    .map((part) => part.image)
  if (!urls.length) throw new ProviderError('unknown', '百炼没有返回生成图片')
  return {
    state: 'succeeded',
    outputs: urls.map((url) => fileOutput('image', url)),
    usage: parseUsage(data),
  }
}

/** 图片生成：转售模型走各家协议，其余走百炼原生接口。 */
export async function generateImage(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
): Promise<SubmitResult> {
  const protocol = resaleImage(resolved.channel.protocol)
  if (!protocol) return generateNativeImage(request, ctx, resolved)
  const maxMB = modelLimits(resolved).media?.image?.maxMB
  return generateResaleImage(request, ctx, resolved, protocol, {
    read: (ref) => readAsset(ctx, ref),
    upload: (ref, source) => uploadAsset(ctx, ref, request.model, undefined, source, maxMB),
  })
}

/** 局部重绘：先核对张数和提示词，再交给注入的预处理实现。 */
export async function editImage(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
  edit: ImageEditPreparer | undefined,
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'image.edit'>
  const prompt = typeof input.prompt === 'string' ? input.prompt : ''
  if (!prompt.trim()) throw new ProviderError('invalid_input', '局部重绘需要提示词')
  const limits = modelLimits(resolved)
  const maxCount = limits.count?.max ?? 1
  const count = input.count ?? 1
  // 次数在上传之前拒绝：不满足时不会先传两张图再失败。
  if (!Number.isInteger(count) || count < 1 || count > maxCount)
    throw new ProviderError('invalid_input', `万相图像编辑一次仅支持生成 ${maxCount} 张`)
  if (!edit)
    throw new ProviderError(
      'invalid_input',
      '局部重绘需要蒙版预处理与临时 OSS 上传：请从 modelbay/bailian/node 引入 prepareImageEditRequest，再用 createBailianAdapter(models, { edit: prepareImageEditRequest }) 注入',
    )
  const body = await edit(ctx, {
    model,
    prompt,
    image: input.image,
    mask: input.mask,
    count,
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
    ...(input.extra ? { extra: input.extra } : {}),
  })
  return submitImageTask(ctx, body)
}

/** 精修：AI 放大或扩图，取值范围和默认值来自声明。 */
export async function processImage(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
  prepare: ImageProcessPreparer = prepareProcessRequest,
): Promise<SubmitResult> {
  const { model } = request
  const input = request.input as CapabilityInput<'image.process'>
  const limits = modelLimits(resolved)
  const operations = limits.imageOperations ?? ['upscale', 'outpaint']
  if (!operations.includes(input.operation))
    throw new ProviderError('invalid_input', `万相精修支持的操作：${operations.join('、')}`)
  if (!input.image || input.image.kind !== 'image')
    throw new ProviderError('invalid_input', '万相精修需要图片原图')
  const maxPrompt = limits.promptMaxLength ?? 800
  if (input.prompt && input.prompt.length > maxPrompt)
    throw new ProviderError('invalid_input', `万相精修提示词不能超过 ${maxPrompt} 字`)
  const rules = limits.process
  // 缺值时用声明里的默认值（产品层的默认值也写在声明里，代码不硬编码）。
  let scale: number | undefined
  let expansion: { top: number; bottom: number; left: number; right: number } | undefined
  if (input.operation === 'upscale') {
    const range = rules?.scale
    if (!range) throw new ProviderError('invalid_input', '所选模型不支持 AI 放大')
    scale = input.scale ?? range.default
    if (scale === undefined)
      throw new ProviderError('invalid_input', `请指定 AI 放大倍数（${range.min}–${range.max}）`)
    if (!Number.isFinite(scale) || scale < range.min || scale > range.max)
      throw new ProviderError('invalid_input', `AI 放大倍数须为 ${range.min}–${range.max}`)
  } else {
    const range = rules?.expansion
    if (!range) throw new ProviderError('invalid_input', '所选模型不支持扩图')
    expansion = input.expansion ?? range.default
    if (!expansion)
      throw new ProviderError('invalid_input', `请指定扩图比例（各边 ${range.min}–${range.max}）`)
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      const value = expansion[side]
      if (!Number.isFinite(value) || value < range.min || value > range.max)
        throw new ProviderError(
          'invalid_input',
          `扩图${EXPANSION_LABELS[side]}比例须为 ${range.min}–${range.max}`,
        )
    }
  }
  const source = await readAsset(ctx, input.image)
  if (!source.data.length) throw new ProviderError('invalid_input', '万相精修原图不能是空文件')
  // 原图的格式要求以模型声明为准；宿主给出媒体元数据（files）时缺项也拒绝
  const problems = mediaRequirementProblems(
    limits.media?.process,
    {
      mime: source.mime,
      size: source.data.length,
      width: source.width,
      height: source.height,
    },
    {
      title: resolved.declaration.title,
      label: '万相精修原图',
      strict: Boolean(ctx.files),
    },
  )
  if (problems.length) throw new ProviderError('invalid_input', problems[0]!)
  const body = await prepare(ctx, {
    model,
    image: input.image,
    source,
    operation: input.operation as 'upscale' | 'outpaint',
    ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(expansion !== undefined ? { expansion } : {}),
  })
  return submitImageTask(ctx, body)
}
