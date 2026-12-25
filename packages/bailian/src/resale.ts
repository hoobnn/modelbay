/**
 * 百炼转售的第三方图片、视频模型：可灵、爱诗（PixVerse）、Vidu、MiniMax。
 *
 * 接口与百炼自有模型相同（异步任务），素材类型和参数名按厂商各不相同。声明用渠道的
 * `protocol` 指明请求体形态，这里只负责换算；取值范围都在声明里。
 *
 * 2026-12-22 核对官方 API 参考（https://docs.bailian.console.aliyun.com/zh/model-studio/ 下的
 * kling / pixverse / vidu / minimax 各页）；2026-12-25 复核 kling（新增 4.5 Preview 与 4.0 Flash）。
 */
import {
  imageModelProblem,
  mediaRequirementProblems,
  ProviderError,
  toModelInfo,
  videoReferencePrompt,
  videoReferenceTokens,
  type AdapterContext,
  type AdapterRequest,
  type AssetRef,
  type CapabilityInput,
  type LoadedFile,
  type ResolvedModel,
  type SubmitResult,
  type VideoMedia,
} from '@modelbay/core'
import { optionKeys } from '@modelbay/shared'
import { asJson, pollAfter, requestJson, type Json } from './http'
import { passthroughParameters } from './mcp/arguments'
import { optionsProblem } from './options'

const IMAGE_GENERATION_PATH = '/api/v1/services/aigc/image-generation/generation'

const VIDEO_PROTOCOLS = [
  'kling',
  'kling-resolution',
  'pixverse',
  'pixverse-size',
  'vidu',
  'minimax-video',
] as const
const IMAGE_PROTOCOLS = ['kling-image', 'kling-long-image', 'vidu-image', 'vidu-ratio'] as const
export type ResaleVideoProtocol = (typeof VIDEO_PROTOCOLS)[number]
type ResaleImageProtocol = (typeof IMAGE_PROTOCOLS)[number]

export function resaleVideo(protocol: string | undefined): ResaleVideoProtocol | undefined {
  return VIDEO_PROTOCOLS.find((item) => item === protocol)
}

export function resaleImage(protocol: string | undefined): ResaleImageProtocol | undefined {
  return IMAGE_PROTOCOLS.find((item) => item === protocol)
}

/** 官方只给固定的像素尺寸，按「档位 → 画幅」查表。 */
type SizeTable = Record<string, Record<string, string>>

const PIXVERSE_SIZES: SizeTable = {
  '360P': {
    '16:9': '640*360',
    '4:3': '640*480',
    '1:1': '640*640',
    '3:4': '480*640',
    '9:16': '360*640',
    '3:2': '640*432',
    '2:3': '432*640',
    '21:9': '640*288',
  },
  '540P': {
    '16:9': '1024*576',
    '4:3': '1024*768',
    '1:1': '1024*1024',
    '3:4': '768*1024',
    '9:16': '576*1024',
    '3:2': '1024*688',
    '2:3': '688*1024',
    '21:9': '1024*448',
  },
  '720P': {
    '16:9': '1280*720',
    '4:3': '1108*832',
    '1:1': '960*960',
    '3:4': '832*1108',
    '9:16': '720*1280',
    '3:2': '1200*800',
    '2:3': '800*1200',
    '21:9': '1280*560',
  },
  '1080P': {
    '16:9': '1920*1080',
    '4:3': '1664*1248',
    '1:1': '1440*1440',
    '3:4': '1248*1664',
    '9:16': '1080*1920',
    '3:2': '1776*1184',
    '2:3': '1184*1776',
    '21:9': '1920*832',
  },
}

const VIDU_VIDEO_SIZES: SizeTable = {
  '540P': {
    '16:9': '1024*576',
    '4:3': '1024*768',
    '1:1': '1024*1024',
    '3:4': '768*1024',
    '9:16': '576*1024',
  },
  '720P': {
    '16:9': '1280*720',
    '4:3': '1280*960',
    '1:1': '1280*1280',
    '3:4': '960*1280',
    '9:16': '720*1280',
  },
  '1080P': {
    '16:9': '1920*1080',
    '4:3': '1920*1440',
    '1:1': '1808*1808',
    '3:4': '1440*1920',
    '9:16': '1080*1920',
  },
  '2K': {
    '16:9': '2560*1440',
    '4:3': '1920*1440',
    '1:1': '1440*1440',
    '3:4': '1440*1920',
    '9:16': '1440*2560',
  },
  '4K': {
    '16:9': '3840*2160',
    '4:3': '2880*2160',
    '1:1': '2160*2160',
    '3:4': '2160*2880',
    '9:16': '2160*3840',
  },
}

/** vidu-image 系列的固定尺寸；vidu-i2.5 收自定义尺寸，这些值也都满足它的约束。 */
const VIDU_IMAGE_SIZES: SizeTable = {
  '1K': {
    '1:1': '1024*1024',
    '1:2': '720*1440',
    '2:1': '1440*720',
    '4:3': '1024*768',
    '3:4': '768*1024',
    '16:9': '1920*1088',
    '9:16': '1088*1920',
    '3:2': '1536*1024',
    '2:3': '1024*1536',
    '21:9': '1920*816',
    '9:21': '816*1920',
  },
  '2K': {
    '1:1': '2048*2048',
    '1:2': '1088*2160',
    '2:1': '2160*1088',
    '4:3': '2736*2048',
    '3:4': '2048*2736',
    '16:9': '2560*1440',
    '9:16': '1440*2560',
    '3:2': '3072*2048',
    '2:3': '2048*3072',
    '21:9': '2560*1104',
    '9:21': '1104*2560',
  },
  '4K': {
    '1:1': '2880*2880',
    '1:2': '1440*2880',
    '2:1': '2880*1440',
    '4:3': '3312*2480',
    '3:4': '2480*3312',
    '16:9': '3840*2160',
    '9:16': '2160*3840',
    '3:2': '3520*2352',
    '2:3': '2352*3520',
    '21:9': '3840*1648',
    '9:21': '1648*3840',
  },
}

function invalid(message: string): never {
  throw new ProviderError('invalid_input', message)
}

function lookup(table: SizeTable, resolution: string, ratio: string, title: string): string {
  return table[resolution]?.[ratio] ?? invalid(`${title} 没有 ${resolution}、${ratio} 对应的尺寸`)
}

export interface ResaleVideoInput {
  title: string
  prompt: string
  resolution: string
  /** 画幅；adaptive 是自适应，undefined 表示没填。 */
  ratio?: string
  duration?: number
  /** 声明里代表自适应时长的值。 */
  adaptiveDuration?: number
  audio?: boolean
  seed?: number
  references: readonly AssetRef[]
  mode: 'text' | 'image' | 'lastFrame' | 'frames' | 'reference'
  /** 已按声明检查过的专属参数。 */
  extra: Json
  /** 声明没列出的官方参数，原样放进 parameters；适配器换算出的值优先。 */
  passthrough: Json
}

/** 上传素材之前的组合检查：声明表达不了、又会让任务提交后才失败的规则。 */
export function checkResaleVideo(protocol: ResaleVideoProtocol, input: ResaleVideoInput): void {
  const videos = input.references.filter((ref) => ref.kind === 'video').length
  if (protocol === 'kling' && input.extra.reference_task_type === 'edit' && !videos)
    invalid('视频编辑需要参考视频')
  if (protocol === 'kling' && input.extra.keep_original_sound === true && !videos)
    invalid('保留原声需要参考视频')
  if (protocol === 'minimax-video' && input.mode === 'text' && input.ratio === 'adaptive')
    invalid(`${input.title} 文生视频需要选择具体画幅`)
  if (protocol === 'pixverse' && input.mode === 'reference' && videos !== 1) {
    if (input.ratio === 'adaptive') invalid(`${input.title} 只有一段参考视频时才能自适应画幅`)
    if (input.duration !== undefined && input.duration === input.adaptiveDuration)
      invalid(`${input.title} 只有一段参考视频时才能自适应时长`)
  }
}

const KLING_MEDIA = { image: 'refer', video: 'feature' } as Record<string, string>
const MINIMAX_MEDIA = {
  image: 'image_url',
  video: 'feature',
  audio: 'driving_audio',
} as Record<string, string>

/** 爱诗用 `@名称 ` 引用素材，名称后必须留一个空格。 */
function pixversePrompt(prompt: string): string {
  let text = prompt
  for (const token of videoReferenceTokens(prompt).reverse())
    text = `${text.slice(0, token.start)}@${token.kind}${token.index} ${text.slice(token.end).replace(/^ /, '')}`
  return text
}

/** 归一化输入 → 官方请求体（不含 model）。media 的顺序与素材顺序一致。 */
export function resaleVideoBody(
  protocol: ResaleVideoProtocol,
  input: ResaleVideoInput,
  media: readonly VideoMedia[],
): Json {
  const { resolution, ratio, duration, audio, seed, mode, passthrough } = input
  const kindOf = (item: VideoMedia) => item.type.replace('reference_', '')
  const isFrame = (item: VideoMedia) => item.type === 'first_frame' || item.type === 'last_frame'
  const common = { watermark: false, ...passthrough }
  const prompt = input.prompt.trim() ? input.prompt : undefined

  if (protocol === 'kling' || protocol === 'kling-resolution') {
    const { reference_task_type: task, ...extra } = { ...common, ...input.extra } as Json
    const { element_list, voice_list, draft_id, ...parameters } = extra
    const base = task === 'edit' ? media.find((item) => kindOf(item) === 'video') : undefined
    return {
      input: {
        prompt: prompt && videoReferencePrompt(prompt, 'kling'),
        media: media.length
          ? media.map((item) => ({
              type: isFrame(item) ? item.type : item === base ? 'base' : KLING_MEDIA[kindOf(item)],
              url: item.url,
            }))
          : undefined,
        element_list,
        voice_list,
        draft_id,
      },
      parameters: {
        ...parameters,
        // 4.5 改用 resolution 选清晰度，不收 mode
        ...(protocol === 'kling'
          ? { mode: { '720P': 'std', '1080P': 'pro', '4K': '4k' }[resolution] }
          : { resolution: resolution.toLowerCase() }),
        // 有帧图时画幅跟随帧图
        ...(ratio && ratio !== 'adaptive' && (mode === 'text' || mode === 'reference')
          ? { aspect_ratio: ratio }
          : {}),
        duration,
      },
    }
  }

  if (protocol === 'minimax-video')
    return {
      input: {
        prompt: prompt && videoReferencePrompt(prompt, 'minimax'),
        media: media.length
          ? media.map((item) => ({
              type: isFrame(item) ? item.type : MINIMAX_MEDIA[kindOf(item)],
              url: item.url,
            }))
          : undefined,
      },
      parameters: {
        ...common,
        ...input.extra,
        resolution,
        ratio: mode === 'text' ? (ratio ?? '16:9') : mode === 'reference' ? ratio : undefined,
        duration,
      },
    }

  if (protocol === 'vidu')
    return {
      input: {
        prompt: prompt && videoReferencePrompt(prompt, 'bailian'),
        media: media.length ? media.map(({ url }) => ({ type: 'image', url })) : undefined,
      },
      parameters: {
        ...common,
        ...input.extra,
        resolution,
        // 官方只在同时给出档位和尺寸时才按画幅输出
        size: ratio && lookup(VIDU_VIDEO_SIZES, resolution, ratio, input.title),
        duration,
        audio,
        seed,
      },
    }

  const counts: Record<string, number> = {}
  return {
    input: {
      prompt: prompt && pixversePrompt(prompt),
      media: media.length
        ? media.map((item) => {
            if (isFrame(item))
              return { type: mode === 'image' ? 'image_url' : item.type, url: item.url }
            const kind = kindOf(item)
            counts[kind] = (counts[kind] ?? 0) + 1
            return { type: `${kind}_url`, url: item.url, ref_name: `${kind}${counts[kind]}` }
          })
        : undefined,
    },
    parameters: {
      ...common,
      ...input.extra,
      ...(protocol === 'pixverse-size'
        ? { size: lookup(PIXVERSE_SIZES, resolution, ratio ?? '16:9', input.title) }
        : {
            resolution,
            ...(ratio ? { aspect_ratio: ratio === 'adaptive' ? 'auto' : ratio } : {}),
          }),
      duration: duration !== undefined && duration === input.adaptiveDuration ? 'auto' : duration,
      audio,
      seed,
    },
  }
}

/** 公网地址原样提交；其余素材读出来检查后上传。 */
export interface ResaleImageHost {
  read(ref: AssetRef): Promise<LoadedFile>
  upload(ref: AssetRef, source: LoadedFile): Promise<string>
}

/** 转售生图：异步任务，结果由 poll 从 output.choices 读取。 */
export async function generateResaleImage(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: ResolvedModel,
  protocol: ResaleImageProtocol,
  host: ResaleImageHost,
): Promise<SubmitResult> {
  const input = request.input as CapabilityInput<'image.generate'>
  const spec = toModelInfo(resolved.declaration, resolved.channel)
  const limits = spec.limits ?? {}
  const { title } = spec
  if (!input.prompt.trim()) invalid('图片提示词不能为空')
  // oxlint-disable-next-line typescript/no-misused-spread -- 平台按字符（Unicode 码点）计数
  if (limits.promptMaxLength && [...input.prompt].length > limits.promptMaxLength)
    invalid(`${title} 提示词最多 ${limits.promptMaxLength} 个字符`)

  const raw = asJson(input.extra)
  const passthrough = passthroughParameters(input)
  const names = optionKeys(spec.optionsSchema)
  const pick = (source: Json) =>
    Object.fromEntries(Object.entries(source).filter(([key]) => names.includes(key)))
  const extra = { ...pick(passthrough), ...pick(raw) } as Json
  if (optionsProblem(spec.optionsSchema, extra)) invalid(`${title} 专属参数无效`)

  const refs = input.references ?? []
  if (refs.some((ref) => ref.kind !== 'image')) invalid('参考资产必须是图片')
  const count = input.count ?? (typeof raw.n === 'number' ? raw.n : 1)
  const seed = input.seed ?? (raw.seed as number | undefined)
  if (seed !== undefined && !limits.seed) invalid(`${title} 不支持 seed`)
  const aspect = (raw.aspectRatio ?? passthrough.aspect_ratio) as string | undefined
  let size = typeof raw.size === 'string' && raw.size ? raw.size.replace(/[x×]/, '*') : undefined
  if (!size && input.width !== undefined && input.height !== undefined)
    size = `${input.width}*${input.height}`
  const [width, height] =
    size && size !== 'auto' ? size.split('*').map(Number) : [input.width, input.height]
  const problem = imageModelProblem(
    spec,
    {
      count,
      resolution: input.resolution,
      aspectRatio: aspect,
      width,
      height,
      seed,
      negativePrompt: input.negativePrompt,
      options: { ...extra, negative_prompt: raw.negative_prompt, size },
    },
    refs.length,
  )
  if (problem) invalid(problem)
  if (size === 'auto' && !limits.image?.size?.auto) invalid(`${title} 不支持 size=auto`)

  const resolution = input.resolution ?? limits.defaultResolution
  let parameters: Json = { watermark: false, ...passthrough, ...extra }
  let imageTypes: string[] = []
  if (protocol === 'kling-image') {
    Object.assign(parameters, {
      resolution: resolution?.toLowerCase(),
      ...(aspect ? { aspect_ratio: aspect } : {}),
      n: extra.result_type === 'series' ? undefined : count,
    })
  } else if (protocol === 'kling-long-image') {
    const skill = extra.skill
    if (!skill) invalid(`${title} 需要用 skill 选择 ecommerce（电商详情页）或 webpage（网页设计）`)
    if (skill === 'ecommerce' && !refs.length) invalid('电商详情页需要 1–3 张商品参考图')
    const { image_type: type, ...rest } = parameters
    if (skill === 'webpage') {
      if (refs.length > 2) invalid('网页设计最多一张风格参考图和一张主体参考图')
      // 两张时按官方示例的顺序：先风格、后主体
      imageTypes = refs.length === 2 ? ['style', 'subject'] : [String(type ?? 'subject')]
    }
    parameters = { ...rest, resolution: resolution?.toLowerCase() }
  } else if (protocol === 'vidu-ratio') {
    Object.assign(parameters, { resolution, aspect_ratio: aspect, n: count })
  } else {
    // 没选档位和画幅时不发 size，由平台决定
    if (!size && (input.resolution || (aspect && aspect !== 'auto')))
      size = lookup(
        VIDU_IMAGE_SIZES,
        input.resolution ?? limits.resolutions?.[0] ?? '1K',
        aspect ?? '1:1',
        title,
      )
    Object.assign(parameters, { size, n: count, seed })
  }

  const { element_list, ...wire } = parameters
  const content: Json[] = [{ text: input.prompt }]
  // 先读完、查完全部素材再上传，避免传到一半才发现不合要求
  const sources = new Map<AssetRef, LoadedFile>()
  for (const ref of refs) {
    if (isPublicUrl(ref.assetId)) continue
    const source = await host.read(ref)
    const [issue] = mediaRequirementProblems(
      limits.media?.image,
      {
        mime: source.mime,
        size: source.data.length,
        width: source.width,
        height: source.height,
      },
      { title, label: '参考图片', strict: Boolean(ctx.files) },
    )
    if (issue) invalid(issue)
    sources.set(ref, source)
  }
  const urls = await Promise.all(
    refs.map(async (ref) => {
      const source = sources.get(ref)
      return source ? host.upload(ref, source) : ref.assetId
    }),
  )
  const oss = urls.some((url) => url.startsWith('oss://'))
  for (const [index, image] of urls.entries())
    content.push({ image, ...(imageTypes[index] ? { image_type: imageTypes[index] } : {}) })
  const data = await requestJson(
    ctx,
    IMAGE_GENERATION_PATH,
    {
      model: request.model,
      input: { messages: [{ role: 'user', content }], element_list },
      parameters: wire,
    },
    { asyncTask: true, oss },
  )
  return { state: 'pending', remoteId: resaleTaskId(data), pollAfterMs: pollAfter(ctx) }
}

export function isPublicUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value)
}

/** 提交响应里的任务 ID；缺失时不能当作没提交。 */
export function resaleTaskId(data: Json): string {
  const taskId = asJson(data.output).task_id
  if (typeof taskId !== 'string' || !taskId)
    throw new ProviderError('unknown', '百炼未返回 task_id；请勿重新提交任务', {
      outcome: 'unknown',
    })
  return taskId
}
