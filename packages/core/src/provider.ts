import { z } from 'zod'
import type { AssetRef } from './assets'
import type { RealtimeSession } from './capabilities'

/** 模型可接受的归一化请求类型 */
export const Capability = z.enum([
  'text.chat',
  'image.generate',
  'image.edit',
  'image.process',
  'video.generate',
  'audio.speech',
  'audio.music',
  'audio.sfx',
  'audio.transcribe',
])
export type Capability = z.infer<typeof Capability>

// ── 各能力的输入（归一化后的公共字段；平台特有参数放 extra） ─────────────

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  /** Text or a mix of text and images. Use a string for a tool result. */
  content: string | Array<{ type: 'text'; text: string } | { type: 'image'; image: AssetRef }>
  /** Calls requested by the assistant in this turn, including any parallel calls. */
  toolCalls?: ChatToolCall[]
  /** Replay this state with the same model's assistant message. Keep it out of displayed text. */
  continuation?: { model: string; reasoningContent?: string; encryptedContent?: string }
  /** ID of the call answered by this tool result. */
  toolCallId?: string
  /** Name of the function that produced this tool result. */
  toolName?: string
}

/** A host function whose parameters are described by a JSON Schema. */
export interface ChatTool {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/** A function call requested by the model. The host decides whether to execute it. */
export interface ChatToolCall {
  id: string
  name: string
  arguments: Record<string, unknown>
}

export interface CapabilityInputs {
  'text.chat': {
    messages: ChatMessage[]
    /** JSON Schema for the structured answer. */
    jsonSchema?: Record<string, unknown>
    /** Functions available to models with the `tools` feature. Requests appear in `tool_calls` outputs. */
    tools?: ChatTool[]
    /** Tool selection policy. Support for a forced call varies by provider. */
    toolChoice?: 'auto' | 'none' | 'required'
    temperature?: number
    maxTokens?: number
  }
  'image.generate': {
    prompt: string
    negativePrompt?: string
    /** 参考图（图生图 / 多参考图） */
    references?: AssetRef[]
    width?: number
    height?: number
    /** 分辨率档位，取模型 `limits.resolutions` 里的值；和画幅一起换算成平台尺寸，显式宽高优先 */
    resolution?: string
    count?: number
    seed?: number
  }
  /**
   * 局部重绘：只改蒙版白色区域，其余保持原样。声明这项能力的模型必须原生支持蒙版，
   * 不能用整图重绘或裁切贴回冒充
   */
  'image.edit': {
    image: AssetRef
    /** PNG，与原图同宽高；白色 = 重绘，黑色 = 保留 */
    mask: AssetRef
    prompt: string
    count?: number
    seed?: number
  }
  'image.process': {
    image: AssetRef
    operation: 'upscale' | 'outpaint' | 'cutout'
    prompt?: string
    scale?: number
    expansion?: { top: number; bottom: number; left: number; right: number }
  }
  'video.generate': {
    prompt: string
    /** 首帧 / 尾帧与 references 互斥：各家平台都不允许混用 */
    firstFrame?: AssetRef
    lastFrame?: AssetRef
    references?: AssetRef[]
    /** 是否同时生成音频（环境音、音效、对白）；不传用平台默认 */
    audio?: boolean
    /** 秒 */
    duration?: number
    aspectRatio?: string
    /** 分辨率，取模型 `limits.resolutions` 里的值 */
    resolution?: string
    seed?: number
  }
  'audio.speech': {
    text: string
    voice?: string
    /** 情绪、语气等自然语言指令 */
    instruction?: string
    speed?: number
  }
  'audio.music': { prompt: string; duration?: number }
  'audio.sfx': { prompt: string; duration?: number }
  'audio.transcribe': { audio: AssetRef; language?: string }
}

/**
 * 语音识别的一段（秒，相对音频开头）。
 * audio.transcribe 返回全文 `{ type: 'text' }`，能给出时间戳时再加一个
 * `{ type: 'json', value: { segments: TranscriptSegment[] } }`，序列导出用它校准字幕。
 */
export interface TranscriptSegment {
  start: number
  end: number
  text: string
}

export type CapabilityInput<C extends Capability> = CapabilityInputs[C] & {
  /** 平台特有参数，原样传给 Provider */
  extra?: Record<string, unknown>
}

/** Provider 返回的结果：文本、结构化数据或文件（宿主负责下载并存入资产库） */
export type ProviderOutput =
  | { type: 'text'; text: string }
  | { type: 'json'; value: unknown }
  /** Calls for the host to handle. The same turn can also include a separate text output. */
  | { type: 'tool_calls'; calls: ChatToolCall[]; continuation?: ChatMessage['continuation'] }
  | {
      type: 'file'
      kind: 'image' | 'video' | 'audio' | 'subtitle'
      /** Track type or subtitle origin, when supplied by the provider. */
      role?: string
      /** Provider's description of an individual audio track. */
      description?: string
      mime: string
      /** 远端地址（宿主会下载，需在清单 permissions.network 里声明域名）或直接给字节 */
      url?: string
      data?: Uint8Array
      name?: string
    }

export interface ProviderUsage {
  inputTokens?: number
  outputTokens?: number
  /** 生成的秒数（视频、音频） */
  seconds?: number
  characters?: number
  images?: number
}

/** 提交结果：同步平台直接给结果，异步平台给远端任务 id 由宿主轮询 */
export type SubmitResult =
  | { state: 'succeeded'; outputs: ProviderOutput[]; usage?: ProviderUsage }
  | { state: 'pending'; remoteId: string; pollAfterMs?: number }

export type PollResult =
  | {
      state: 'pending'
      progress?: number
      pollAfterMs?: number
      /** 远端任务是在平台排队还是已开始生成；不给时界面只显示“平台已受理” */
      remote?: 'queued' | 'running'
    }
  | { state: 'succeeded'; outputs: ProviderOutput[]; usage?: ProviderUsage }
  | { state: 'failed'; error: ProviderErrorInfo }

export const ProviderErrorCode = z.enum([
  'auth',
  'quota',
  'rate_limit',
  'invalid_input',
  'content_policy',
  'timeout',
  'unavailable',
  'cancelled',
  'unknown',
])
export type ProviderErrorCode = z.infer<typeof ProviderErrorCode>

export interface ProviderErrorInfo {
  code: ProviderErrorCode
  message: string
  retryable?: boolean
}

/** Provider 抛出的归一化错误；调用方按 code 处理失败原因 */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode
  readonly retryable: boolean
  /**
   * unknown：请求可能已经到达平台（如提交时网络断开、响应读不出来），不能当作没提交。
   * 宿主据此把提交记为「状态未知」，不自动重新提交
   */
  readonly outcome?: 'unknown'
  constructor(
    code: ProviderErrorCode,
    message: string,
    opts: { retryable?: boolean; cause?: unknown; outcome?: 'unknown' } = {},
  ) {
    super(message, { cause: opts.cause })
    this.name = 'ProviderError'
    this.code = code
    if (opts.outcome) this.outcome = opts.outcome
    this.retryable =
      opts.retryable ?? (code === 'rate_limit' || code === 'unavailable' || code === 'timeout')
  }
}

/**
 * 一类素材（参考图 / 参考视频 / 参考音频 / 精修原图）的格式要求。
 * 声明式：适配器提交前按它挡一次，宿主在运行前按同一份声明提前提醒，
 * 用户不用等到上游报错才知道素材不合要求。
 */
export interface MediaRequirement {
  /** 接受的 MIME（小写）；不声明表示不限 */
  mime?: string[]
  /** 单个文件大小上限（MB） */
  maxMB?: number
  /** 大小必须严格小于上限（MB） */
  maxMBExclusive?: boolean
  /** 文件大小下限（字节）；用来拒绝空文件 */
  minBytes?: number
  /** 宽高下限（像素） */
  minEdge?: number
  /** 宽高上限（像素） */
  maxEdge?: number
  /** 总像素下限 */
  minPixels?: number
  /** 总像素上限 */
  maxPixels?: number
  /** 宽高比下限 */
  minRatio?: number
  /** 宽高比上限 */
  maxRatio?: number
  /** 单段时长下限（秒）；0 表示只要能读到有效时长 */
  minDuration?: number
  /** 单段时长上限（秒） */
  maxDuration?: number
  /** At least one clip must reach this duration in seconds. Each clip still has to meet `minDuration`. */
  minDurationForOne?: number
  /** 同类素材合计时长上限（秒） */
  totalDurationMax?: number
  /** 参考视频总时长加输出时长之和的上限（秒） */
  totalWithOutputMax?: number
  /** 请求没有给出输出时长时按这个值算（秒）；只在 totalWithOutputMax 生效时用得上 */
  outputDurationDefault?: number
  /** 接受的视频编码（ffprobe 的 codec_name） */
  videoCodecs?: string[]
  /** 帧率下限 */
  minFrameRate?: number
  /** 帧率上限 */
  maxFrameRate?: number
  /** 接受的音轨编码 */
  audioCodecs?: string[]
  /** 允许 PCM 音轨的容器 MIME（其余容器的 PCM 一律拒绝） */
  pcmAudioMimes?: string[]
}

/** 模型对参考素材与原图的格式要求 */
export interface MediaRequirements {
  /** 参考图 */
  image?: MediaRequirement
  /** 首尾帧；不声明时按参考图的要求 */
  frame?: MediaRequirement
  /** 参考视频 */
  video?: MediaRequirement
  /** 参考音频 */
  audio?: MediaRequirement
  /** Input for stem separation, independent of reference audio limits. */
  separateAudio?: MediaRequirement
  /** image.process 的原图要求 */
  process?: MediaRequirement
  /** 按任务模式追加的参考视频要求（如编辑参考视频的最短时长） */
  videoTasks?: Record<string, MediaRequirement>
}

/**
 * 语音合成模型专属的约束与默认值。
 *
 * 这些都是模型数据（哪些音色能复刻、能用哪些语种、指令能写多长），写在声明里，
 * 适配器只按声明判断，不在代码里维护型号清单。
 */
export interface SpeechLimits {
  /** 自然语言指令的字符上限（汉字按 2 计）；不声明表示不限 */
  instructionMaxLength?: number
  /** 支持音色复刻（voice clone） */
  voiceClone?: boolean
  /** 支持音色设计（voice design） */
  voiceDesign?: boolean
  /**
   * 复刻时 `language_hints` 可用的语种（ISO 639-1 代码）。
   * 不声明表示该模型不支持 `language_hints`。
   */
  cloneLanguages?: string[]
  /** 复刻支持音频预处理参数（`enable_preprocess` / `max_prompt_audio_length`） */
  clonePreprocess?: boolean
  /** 支持 `language=other`（官方只对部分模型开放其余语种） */
  otherLanguage?: boolean
  /** 不指定音色时使用的系统音色 */
  defaultVoice?: string
  /** 音量倍率的范围 */
  volume?: { min: number; max: number }
  /** 音高偏移的范围 */
  pitch?: { min: number; max: number }
}

/**
 * 模型对通用参数的约束。宿主按它收窄选项、换模型时校正取值、提交前检查；
 * 没声明的项按宿主指定的范围处理。
 */
export interface ModelLimits {
  /** Maximum serialized request size in MiB, including any base64 payloads. */
  requestMaxMB?: number
  /** 最终提示词上限（含上游文本、参考图对应说明与分隔符，按 JS string.length 计数） */
  promptMaxLength?: number
  /** 支持的画幅（`16:9` 这种写法） */
  aspectRatios?: string[]
  /** 可选分辨率（平台自己的写法，如 `720p`、`2K`）；不声明时不显示分辨率，用平台默认 */
  resolutions?: string[]
  /** 未选择分辨率时适配器实际提交的值；表单与实际输入预览据此显示 */
  defaultResolution?: string
  /** 图片生成的组合限制；由表单、输入预览、执行器和适配器共同检查。 */
  image?: {
    resolutionsByAspectRatio?: Record<string, string[]>
    referenceResolutions?: string[]
    referenceForbiddenOptions?: Record<string, unknown[]>
    resolutionRequiresAspectRatio?: boolean
    sequential?: { option: string; maxCount: number; resolutions?: string[] }
    maxTotalImages?: number
    size?: {
      minPixels: number
      maxPixels: number
      maxPixelsWithReferences?: number
      maxPixelsSequential?: number
      minRatio?: number
      maxRatio?: number
      auto?: boolean
      tiers?: string[]
    }
  }
  /**
   * 时长范围（秒，整数），adaptive 是请求自适应时长的特殊值，default 是平台要求必填时缺省提交的值。
   * false 表示表单隐藏，宿主不传。
   */
  duration?: { min: number; max: number; adaptive?: number; default?: number } | false
  /** 一次最多生成几张 */
  count?: { max: number }
  /** 一次最多向量化几条文本 */
  embedInputs?: { max: number }
  /**
   * 种子：false 表示不支持，表单隐藏，宿主也不会传给 Provider；
   * 声明范围时只接受范围内的整数（如百炼图片的 0–2147483647）。
   */
  seed?: boolean | { min: number; max: number }
  /**
   * 图片精修（image.process）的取值范围。scale 是放大倍数，expansion 是扩图各边的比例；
   * false 表示不支持这项操作（表单隐藏，适配器提交前也拒绝）。不声明时按宿主指定的范围处理。
   * default 是缺值时用的默认值（例如不传 scale 用几倍放大），也写在声明里，代码不硬编码。
   */
  process?: {
    scale?: { min: number; max: number; default?: number } | false
    expansion?:
      | {
          min: number
          max: number
          default?: { top: number; bottom: number; left: number; right: number }
        }
      | false
  }
  /**
   * 自定义宽高（`image.generate` 的 width / height）的范围：像素含端点，multiple 是步长
   * （如 8 表示宽高都须是 8 的倍数）；false 表示不支持自定义宽高，表单隐藏。
   * 不声明表示不按它限制，由平台或适配器自己换算。
   */
  customSize?: { min: number; max: number; multiple?: number } | false
  /**
   * 反向提示词：false 表示平台不支持，表单隐藏，宿主不传；
   * 有值时预检说明怎么办（拒绝的模型给 blocked，忽略的模型给 notice）。
   */
  negativePrompt?: false
  /** 视频输出格式（如 `mp4`、`mov`）；不声明表示不限，表单只给声明的值 */
  outputFormats?: string[]
  /** 参考图最多几张 */
  references?: { max: number }
  /** Supported reference media for video generation; absent means images only. */
  referenceMedia?: { video: number; audio: number; audioOnly?: boolean }
  /** 参考素材与原图的格式要求；宿主在运行前检查，适配器提交前按同一份声明再挡一次 */
  media?: MediaRequirements
  /** 视频有素材输入时是否允许空提示词；不声明时仍要求提示词。 */
  optionalVideoPrompt?: boolean
  /** 已实现的视频输入模式；缺省时沿用宿主支持的模式。 */
  videoModes?: ReadonlyArray<'text' | 'image' | 'lastFrame' | 'frames' | 'reference'>
  imageOperations?: Array<'upscale' | 'outpaint' | 'cutout'>
  /** 语速范围（倍速）；false 表示不支持，表单隐藏，宿主不传 */
  speed?: { min: number; max: number } | false
  /** 音频输出可选的采样率（Hz）；不声明表示由平台决定 */
  sampleRates?: number[]
  /** Format-specific sample rates, overriding the general list. */
  sampleRatesByFormat?: Record<string, number[]>
  /** false 表示不支持自然语言语气指令，表单隐藏，宿主不传 */
  instruction?: boolean
  /** 语音合成（audio.speech）模型专属的约束与默认值 */
  speech?: SpeechLimits
  /** false 表示不支持调温，表单隐藏，宿主不传 */
  temperature?: false
  /** Omit `top_p` when false because the model fixes the sampling threshold. */
  topP?: false
  /** 对话接口原生支持的控制项，只声明官方写明该模型支持的 */
  chat?: {
    /** 可以强制模型至少调用一个工具（`toolChoice: 'required'`） */
    requiredToolChoice?: true
    /** 支持 `response_format: { type: 'json_object' }` */
    jsonObject?: true
  }
  /** false 表示视频不能选择是否生成音频，表单隐藏，宿主不传 */
  audio?: boolean
}

export type ModelFeature = 'tools' | 'vision' | 'structured'

export interface ModelSpec {
  /** 平台上的模型 id */
  id: string
  title: string
  capabilities: Capability[]
  description?: string
  /** 已停止新购或已弃用，生命周期以模型声明为准 */
  deprecated?: true
  /** 可选的模型提示词指南；只作可阅读的创作参考，不参与执行权限或参数转换。 */
  promptGuide?: { version: string; text: string }
  /**
   * 平台公布的模型版本（快照日期或版本号）。声明了就计入缓存键：同名模型换了权重时旧结果算过期；
   * 平台不公布时不填，模型名不等于不可变的版本
   */
  version?: string
  /** 对话模型的额外特性：tools（工具调用，内置智能体要用）、vision（看图）、structured（宿主要求 jsonSchema 时能交回符合 schema 的 JSON，包括由适配器本地校验） */
  features?: ModelFeature[]
  /**
   * 该模型一次请求能接受的总 token 数（输入 + 输出），以平台官方公布的上下文长度为准。
   * 官方只给最大输入和最大输出时取两者之和；不确定就不填，宿主按未知处理。
   */
  contextWindow?: number
  /** 单次请求最多能输出的 token 数；平台官方公布了才填。 */
  maxOutputTokens?: number
  /**
   * 单次请求最多能接受的输入 token 数。平台官方把它和上下文窗口分开公布时才填
   * （例如上下文窗口 1,050,000、最大输入 922,000）；官方只公布上下文窗口时不填，
   * 宿主按「输入不超过上下文窗口」处理。
   */
  maxInputTokens?: number
  /** 仅允许 Agent 调用。 */
  agentOnly?: boolean
  /** Requires a team subscription on the selected channel. */
  teamOnly?: boolean
  limits?: ModelLimits
  /** 每次提交的大致费用：不填算作未知 */
  price?: { amount: number; currency: string }
  /**
   * 模型专属参数（如 Seedance 的生成音频、返回尾帧）。字段名就是传给 Provider 的 `extra` 键，
   * 都应可选：用户没改的不传，平台用自己的默认值。表单在「模型专属」里按它生成。
   */
  options?: z.ZodObject
  /** 配音模型的预置音色：设定卡按角色性别、年龄从这里挑；不声明的话音色只能手填 */
  voices?: VoicePreset[]
}

/** 平台预置的一个音色 */
export interface VoicePreset {
  /** 传给平台的音色 ID */
  id: string
  title: string
  gender: 'female' | 'male'
  /** 声音年龄感：young 青年，mature 中年及以上；不填算 young */
  age?: 'young' | 'mature'
}

/** 平台列表接口返回的一个模型；只有 id 必填，其余按接口实际返回填写 */
export interface RemoteModel {
  /** 平台上的模型 id */
  id: string
  /** 平台显示名；没给时界面直接用 id */
  name?: string
  /** 平台记录的创建时间（Unix 秒） */
  created?: number
  /** 归属方（如 minimax、volcengine） */
  ownedBy?: string
  /** 平台侧的类型提示；没给时宿主按 id 前缀推断 */
  kind?: 'llm' | 'image' | 'video' | 'speech' | 'music'
  agentOnly?: boolean
  features?: ModelFeature[]
}

/** 复刻进度：训练是平台上的异步过程，宿主按 status 刷新 */
export type VoiceCloneState =
  | { status: 'training' }
  | { status: 'ready' }
  | { status: 'failed'; message: string }

export interface VoiceCloneInput {
  voiceId: string
  sample: AssetRef
  idMode?: 'slot' | 'custom'
  noiseReduction?: boolean
  volumeNormalization?: boolean
  language?: 'zh' | 'en'
  previewText?: string
  promptSample?: AssetRef
  promptText?: string
}

export interface VoiceDesignInput {
  voiceId: string
  prompt: string
  previewText: string
  image?: AssetRef
  language?: 'zh' | 'en'
}

export type VoiceCreationResult = VoiceCloneState & {
  voiceId?: string
  preview?: { data: Uint8Array; mime: string }
}

export interface VoiceDesignSpec<Ctx> {
  voiceId: 'slot' | 'generated'
  hint: string
  maxPromptLength: number
  maxPreviewLength: number
  image?: boolean
  design(input: VoiceDesignInput, ctx: Ctx): Promise<VoiceCreationResult>
}

/**
 * 声音复刻：上传一段样本，在平台上训练出一个只能在这家配音模型里用的音色。
 * 复刻会计费，结果是平台上的音色 ID，不是文件，所以不走模型能力。
 */
export interface VoiceCloneSpec<Ctx> {
  /**
   * 音色 ID 由谁定：slot 要用户填在平台控制台预先开通的音色槽位（如豆包的 S_ 开头 ID），
   * generated 由宿主生成一个新 ID
   */
  voiceId: 'slot' | 'generated'
  customId?: boolean
  promptSample?: boolean
  previewModel?: string
  /** 样本要求，表单里给用户看 */
  hint: string
  /**
   * 样本的格式与大小要求（时长类建议仍写在 hint 里）。
   * 声明式：宿主能读到资产记录里的格式、大小时先挡一次，适配器提交前按同一份声明再挡一次。
   */
  sample?: MediaRequirement
  clone(input: VoiceCloneInput, ctx: Ctx): Promise<VoiceCreationResult>
  /** 查训练状态；clone 直接返回 ready / failed 的平台可以不实现 */
  status?(voiceId: string, ctx: Ctx): Promise<VoiceCreationResult>
}

/** 可序列化的模型描述：专属参数转成 JSON Schema */
export type ModelInfo = Omit<ModelSpec, 'options'> & { optionsSchema?: Record<string, unknown> }

/** 宿主裁剪域名权限的二进制 WebSocket；信号中止时自动关闭。 */
export interface ProviderSocket extends RealtimeSession {
  logId?: string
}

/** 宿主在发送前持久化的关联信息；requestId 不代表平台支持幂等。 */
export interface SubmissionRecord {
  requestId: string
  /** 响应头到达时同步持久化；失败时不得继续读取或重新提交。 */
  response(info: { logId?: string; httpStatus: number }): void
}
