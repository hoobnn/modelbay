/**
 * OpenAI image request construction / response parsing and the `/models`
 * parser. Everything is JSON-based and uses only `ctx.fetch`; the sharp mask
 * inversion for `image.edit` lives in the optional `modelbay/openai/node`
 * subpath.
 */
import {
  ProviderError,
  resolveModel,
  imageModelProblem,
  type ModelDeclaration,
  fromBase64,
  toBase64,
  type AdapterContext,
  type AssetRef,
  type CapabilityInput,
  type ImageExecution,
  type ProviderOutput,
  type SubmitResult,
} from '@modelbay/core'
import {
  asJson,
  executeImage,
  imageDataUrl as encodeImage,
  readAsset,
  type ImageRule,
  type Json,
} from '@modelbay/shared'
import { all } from './models/index'
import { optionDefault, validateOptions } from './options'
import type { EditMaskPreparer, ImageBytes } from './mask'

export { openAiModelList } from '@modelbay/shared'

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

/** 把字节变成 data URL。 */
function dataUrl(image: ImageBytes): string {
  return `data:${image.mime};base64,${toBase64(image.data)}`
}

/** Map a normalized aspect ratio (or explicit width/height) to the platform size. */
export function imageSize(
  input: CapabilityInput<'image.generate'>,
  declaration: ModelDeclaration | undefined,
): string {
  const extra = asJson(input.extra)
  const sizeSchema = asJson(asJson(declaration?.optionsSchema?.properties).size)
  const sizes = asJson(sizeSchema['x-aspectRatioSizes'])
  let size = String(extra.size ?? optionDefault(declaration, 'size') ?? 'auto')
  if (input.width !== undefined || input.height !== undefined) {
    const w = input.width,
      h = input.height
    if (!Number.isInteger(w) || !Number.isInteger(h) || Number(w) <= 0 || Number(h) <= 0)
      invalid('自定义宽高须一起填写正整数')
    size = `${w}x${h}`
  } else if (
    extra.size === undefined &&
    extra.aspectRatio !== undefined &&
    extra.aspectRatio !== 'auto'
  ) {
    const mapped = sizes[String(extra.aspectRatio)]
    if (typeof mapped !== 'string') invalid('不支持所选画幅')
    size = mapped
  }
  if (size !== 'auto') {
    const match = /^([1-9]\d*)x([1-9]\d*)$/.exec(size)
    if (!match) invalid('尺寸须为 auto 或 WIDTHxHEIGHT')
    const width = Number(match[1]),
      height = Number(match[2])
    const multiple = Number(sizeSchema['x-multiple'])
    if (
      !Number.isSafeInteger(width * height) ||
      (multiple && (width % multiple || height % multiple))
    )
      invalid('尺寸不符合声明的倍数或整数范围')
    if (declaration) {
      const problem = imageModelProblem(
        { ...declaration, capabilities: ['image.generate'] },
        { width, height, options: { size } },
        input.references?.length ?? 0,
      )
      if (problem) invalid(problem)
    }
  }
  return size
}

// 本地 data URL 请求体预算。
const MAX_IMAGE_BYTES = 14 * 1024 * 1024

const IMAGE_RULE: ImageRule = {
  notImage: 'OpenAI 只接受图片资产',
  accept: (mime) => ['image/png', 'image/jpeg', 'image/webp'].includes(mime),
  badMime: 'OpenAI 图片须为 PNG、JPEG 或 WebP',
  maxBytes: MAX_IMAGE_BYTES,
  tooLarge: 'OpenAI 图片为空或超过本地 14 MiB 限制',
}

/** 兼容渠道的图片规则：多接受 GIF，上限 20 MiB。 */
const COMPATIBLE_IMAGE_RULE: ImageRule = {
  notImage: '兼容渠道只接受图片资产',
  accept: (mime) => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime),
  badMime: '兼容渠道图片须为 PNG、JPEG、WebP 或 GIF',
  maxBytes: 20 * 1024 * 1024,
  tooLarge: '兼容渠道图片为空或超过 20 MiB',
}

/** 把资产引用变成平台能读的 data URL，本地按官方规则校验类型与大小。 */
export function imageDataUrl(
  ctx: AdapterContext,
  ref: AssetRef,
  label: string,
  channel: 'openai' | 'compatible' = 'openai',
): Promise<string> {
  const rule = channel === 'compatible' ? COMPATIBLE_IMAGE_RULE : IMAGE_RULE
  return encodeImage(
    (image) => readAsset(ctx, image, `${label} 需要宿主注入 files 或 assets 才能发送图片`),
    ref,
    rule,
  )
}

/** Validate declared options and protocol combinations before any asset/network work. */
function imageOptions(
  extra: Json,
  declaration: ModelDeclaration | undefined,
  operation: 'generate' | 'edit' | 'mask',
  count: number,
  references: number,
): { options: Json; format: string } {
  validateOptions(declaration, extra)
  const properties = asJson(declaration?.optionsSchema?.properties)
  const keys = Object.keys(properties)
  if (declaration) {
    const unknown = Object.keys(extra).filter(
      (key) =>
        !keys.includes(key) &&
        !['aspectRatio', 'baseURL', 'stream', 'partial_images', 'prompt_rewriter'].includes(key),
    )
    if (unknown.length) invalid(`模型声明不支持参数：${unknown.join('、')}`)
  }
  const options = Object.fromEntries(
    Object.entries(extra).filter(
      ([key]) =>
        (declaration
          ? keys.includes(key)
          : !['aspectRatio', 'model', 'prompt', 'n', 'images', 'mask', 'baseURL'].includes(key)) &&
        key !== 'size' &&
        key !== 'return_edit_state',
    ),
  )
  const format = String(extra.output_format ?? optionDefault(declaration, 'output_format') ?? 'png')
  if (!['png', 'jpeg', 'webp', 'svg', 'gif'].includes(format)) invalid('不支持的输出格式')
  if (extra.background === 'transparent' && !['png', 'webp'].includes(format))
    invalid('透明背景须使用 PNG 或 WebP')
  if (extra.output_compression !== undefined && !['jpeg', 'webp'].includes(format))
    invalid('output_compression 只适用于 JPEG 或 WebP')
  if (format === 'svg' && count !== 1) invalid('SVG 一次只能生成一张')
  if (
    format !== 'gif' &&
    (extra.frame_count !== undefined || extra.frame_duration_ms !== undefined)
  )
    invalid('帧数与帧间隔只适用于 GIF')
  if (format !== 'svg' && extra.svg !== undefined) invalid('svg 参数只适用于 SVG 输出')
  if (
    extra.stream !== undefined ||
    extra.partial_images !== undefined ||
    extra.prompt_rewriter !== undefined
  )
    invalid('归一化图片接口不支持 stream / partial_images / prompt_rewriter')
  if (extra.markup !== undefined) {
    if (!references) invalid('markup 需要参考图')
    const markup = asJson(extra.markup)
    if (
      Object.keys(markup).length !== 1 ||
      Object.keys(markup).some((k) => !['file_id', 'image_url'].includes(k)) ||
      [markup.file_id, markup.image_url].filter((v) => typeof v === 'string' && v.length > 0)
        .length !== 1
    )
      invalid('markup 必须包含且只包含一个非空 file_id 或 image_url')
  }
  if (extra.store !== undefined && operation === 'generate') invalid('store 只适用于图片编辑')
  if (extra.previous_request_id !== undefined) {
    if (typeof extra.previous_request_id !== 'string' || !extra.previous_request_id.trim())
      invalid('previous_request_id 不能为空')
    if (extra.encrypted_edit_state !== undefined)
      invalid('请在 previous_request_id 和 encrypted_edit_state 中选择一种续编方式')
  }
  if (extra.encrypted_edit_state !== undefined || extra.return_edit_state === true) {
    const rules = asJson(asJson(properties.encrypted_edit_state)['x-editState'])
    if (operation === 'mask' || extra.markup !== undefined)
      invalid('加密编辑状态不支持蒙版或标记层')
    if (extra.encrypted_edit_state !== undefined) {
      if (!references) invalid('encrypted_edit_state 需要上轮图片作为第一张参考图')
      if (typeof extra.encrypted_edit_state !== 'string' || !extra.encrypted_edit_state.trim())
        invalid('encrypted_edit_state 不能为空')
    }
    if (Array.isArray(rules.formats) && !rules.formats.includes(format))
      invalid('加密编辑状态不支持当前输出格式')
    if (typeof rules.count === 'number' && count !== rules.count)
      invalid(`加密编辑状态要求每轮输出 ${rules.count} 张图片`)
    if (typeof rules.maxImages === 'number' && references > rules.maxImages)
      invalid(`加密编辑状态每轮最多输入 ${rules.maxImages} 张图片`)
  }
  return { options, format }
}

function validateImageInput(
  input: { prompt: string; count?: number; references?: AssetRef[] },
  declaration?: ModelDeclaration,
): number {
  const count = input.count ?? 1
  if (!Number.isInteger(count) || count < 1 || !input.prompt?.trim())
    invalid('图片提示词不能为空，数量须为正整数')
  if (declaration?.limits?.count && count > declaration.limits.count.max)
    invalid('图片数量超过模型声明上限')
  if (
    declaration?.limits?.promptMaxLength &&
    input.prompt.length > declaration.limits.promptMaxLength
  )
    invalid('图片提示词超过模型声明上限')
  if (
    declaration?.limits?.references &&
    (input.references?.length ?? 0) > declaration.limits.references.max
  )
    invalid('参考图数量超过模型声明上限')
  return count
}

export interface BuiltImage {
  body: Json
  format: string
  edit: boolean
}

/** Build an `/images/generations` (or `/images/edits`) JSON body. */
export async function buildImageBody(
  model: string,
  input: CapabilityInput<'image.generate'>,
  ctx: AdapterContext,
  label: string,
  declaration: ModelDeclaration | undefined = resolveModel(all, model)?.declaration,
): Promise<BuiltImage> {
  const count = validateImageInput(input, declaration)
  const references = input.references ?? []
  const extra = asJson(input.extra)
  const edit = references.length > 0 || extra.previous_request_id !== undefined
  const { options, format } = imageOptions(
    extra,
    declaration,
    edit ? 'edit' : 'generate',
    count,
    references.length,
  )

  const body: Json = {
    ...options,
    model,
    prompt: input.prompt,
    n: count,
    output_format: format,
    size: imageSize(input, declaration),
  }
  if (references.length) {
    body.images = await Promise.all(
      references.map(async (ref) => ({ image_url: await imageDataUrl(ctx, ref, label) })),
    )
  }
  return { body, format, edit }
}

/** The `/images/edits` body, shared by the root path and the Node subpath. */
export function editRequestBody(opts: {
  model: string
  prompt: string
  count: number
  /** 画质 / 背景 / 输出格式；缺省只发 PNG。 */
  options?: Json
  format?: string
  /** Original image data URL. */
  source: string
  /** Mask data URL (RGBA PNG for OpenAI). */
  mask: string
}): Json {
  return {
    ...opts.options,
    model: opts.model,
    prompt: opts.prompt,
    n: opts.count,
    output_format: opts.format ?? 'png',
    images: [{ image_url: opts.source }],
    mask: { image_url: opts.mask },
  }
}

/**
 * Build an `/images/edits` body from the original image and mask data URLs.
 *
 * 蒙版语义：白色区域重绘、黑色区域保留；OpenAI 要的是 RGBA alpha 蒙版
 * （透明处才重绘），所以必须先经过注入的转换实现把亮度反转成 alpha。
 * 没注入时直接报错，绝不原样发出语义相反的蒙版。
 */
export async function buildEditBody(
  model: string,
  input: CapabilityInput<'image.edit'>,
  ctx: AdapterContext,
  label: string,
  editMask?: EditMaskPreparer,
  declaration: ModelDeclaration | undefined = resolveModel(all, model)?.declaration,
): Promise<BuiltImage> {
  if (!input.image || !input.mask) invalid('请提供原图和蒙版')
  if (!editMask)
    invalid(
      `${label} 图片编辑需要把白色重绘蒙版转成 alpha 蒙版：请从 modelbay/openai/node 引入 editMask，` +
        '再用 createOpenAIAdapter(models, { editMask }) 注入',
    )
  const count = validateImageInput(input, declaration)
  const { options, format } = imageOptions(asJson(input.extra), declaration, 'mask', count, 1)
  // https://developers.openai.com/api/reference/resources/images/methods/edit （2026-12-15）
  // GIF 接受静态参考图，但 frame_count 参数说明明确排除蒙版。
  if (format === 'gif') invalid('GIF 输出不支持蒙版编辑')
  if (options.markup !== undefined) invalid('markup 与 mask 不能同时使用')
  if (input.image.kind !== 'image' || input.mask.kind !== 'image')
    invalid('原图和蒙版必须是图片资产')
  options.size = imageSize({ prompt: input.prompt, extra: input.extra }, declaration)
  const missingSource = `${label} 图片编辑需要宿主注入 files 或 assets 才能读取原图与蒙版`
  const [source, mask] = await Promise.all([
    readAsset(ctx, input.image, missingSource),
    readAsset(ctx, input.mask, missingSource),
  ])
  if (source.data.length > MAX_IMAGE_BYTES || mask.data.length > MAX_IMAGE_BYTES)
    invalid('原图或蒙版超过本地 14 MiB 限制')
  let prepared
  try {
    prepared = await editMask(ctx, {
      source: { data: source.data, mime: source.mime || input.image.mime || 'image/png' },
      mask: { data: mask.data, mime: mask.mime || input.mask.mime || 'image/png' },
    })
  } catch (cause) {
    if (cause instanceof ProviderError && cause.code !== 'invalid_input') throw cause
    throw new ProviderError(
      'invalid_input',
      `${label} 原图或蒙版无法读取、尺寸不一致或转换后过大`,
      {
        cause,
      },
    )
  }
  if (Math.max(prepared.original.data.length, prepared.mask.data.length) > MAX_IMAGE_BYTES)
    invalid(`${label} 原图或蒙版无法读取、尺寸不一致或转换后过大`)
  return {
    body: editRequestBody({
      model,
      prompt: input.prompt,
      count,
      options,
      format,
      source: dataUrl(prepared.original),
      mask: dataUrl(prepared.mask),
    }),
    format,
    edit: true,
  }
}

// 不用 `(?:x{4})*` 分组重复：V8 对几 MB 的高分辨率图片会抛「Maximum call stack size exceeded」
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const isBase64 = (text: string) => text.length % 4 === 0 && BASE64.test(text)

function unknownImage(): ProviderError {
  return new ProviderError('unknown', 'OpenAI 图片响应无效，提交可能已计费，请勿直接重提', {
    outcome: 'unknown',
    retryable: false,
  })
}

type ImageTransport = Pick<
  Extract<ImageExecution, { protocol: 'openai-images' }>,
  'baseURL' | 'post' | 'responseError'
>

/** Submit a validated batch as one request. */
export async function generateOpenAIImage(
  { body, format }: BuiltImage,
  transport: ImageTransport,
  ctx: AdapterContext,
): Promise<SubmitResult> {
  const { model, prompt, n, ...parameters } = body
  const result = await executeImage(ctx, {
    protocol: 'openai-images',
    model: String(model),
    prompt: String(prompt),
    count: Number(n),
    parameters,
    signal: ctx.signal,
    ...transport,
  })
  return imageResult(
    result.images.map((item) => item.data),
    format,
    [result.usage?.inputTokens],
    [result.usage?.outputTokens],
  )
}

/** Parse JSON edits, encrypted edit states and custom gateway responses. */
export function parseImageResponse(
  data: Json,
  format: string,
  continuation?: { requestId?: string; returnEditState?: boolean },
): SubmitResult {
  const items = Array.isArray(data.data) ? data.data : []
  const metadata: Json = {}
  if (continuation?.requestId) metadata.request_id = continuation.requestId
  if (continuation?.returnEditState && items.length === 1) {
    const state = asJson(items[0]).encrypted_edit_state
    if (typeof state === 'string' && state.trim()) metadata.encrypted_edit_state = state
  }
  const usage = asJson(data.usage)
  const svg = asJson(data.svg_usage)
  return imageResult(
    items.map((item) => asJson(item).b64_json),
    format,
    [usage.input_tokens, svg.input_tokens],
    [usage.output_tokens, svg.output_tokens],
    metadata,
  )
}

function imageResult(
  images: unknown[],
  format: string,
  input: unknown[],
  output: unknown[],
  metadata: Json = {},
): SubmitResult {
  if (!images.length) throw unknownImage()
  const outputs: ProviderOutput[] = images.map((encoded) => {
    const data =
      encoded instanceof Uint8Array
        ? encoded
        : typeof encoded === 'string' && isBase64(encoded)
          ? fromBase64(encoded)
          : undefined
    if (!data?.length) throw unknownImage()
    return {
      type: 'file',
      kind: 'image',
      mime: format === 'svg' ? 'image/svg+xml' : `image/${format}`,
      data,
    }
  })
  if (Object.keys(metadata).length) outputs.push({ type: 'json', value: metadata })
  const total = (items: unknown[]) => {
    const values = items.filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0,
    )
    return values.length ? values.reduce((a, b) => a + b, 0) : undefined
  }
  const inputTokens = total(input)
  const outputTokens = total(output)
  return {
    state: 'succeeded',
    outputs,
    usage: {
      images: images.length,
      ...(inputTokens !== undefined ? { inputTokens } : {}),
      ...(outputTokens !== undefined ? { outputTokens } : {}),
    },
  }
}
