/**
 * 0003：模型声明格式。声明文件是纯数据，写成
 * `export default { ... } satisfies ModelDeclaration`。
 * 模型身份（canonicalId）和渠道（channels）分开；生命周期带官方来源。
 */
import { parseModelRef } from './ids'
import type {
  Capability,
  ModelFeature,
  ModelInfo,
  ModelLimits,
  ModelSpec,
  VoicePreset,
} from './provider'
import type { NativeOperationName, NormalizedCapability } from './capabilities'

export type LifecycleStatus =
  | 'active'
  | 'superseded'
  | 'sunsetting'
  | 'closed-to-new-accounts'
  | 'retired'

/** 官方文档页与实际读原文的日期 */
export interface ModelSource {
  url: string
  checkedAt: string
}

export interface Lifecycle {
  status: LifecycleStatus
  /** superseded：官方更推荐的型号 */
  by?: string
  /** sunsetting：官方公布的下线日期 */
  sunsetOn?: string
  /** closed-to-new-accounts：限制生效日期 */
  since?: string
  source: ModelSource
}

/** 同一个模型在各渠道里的 ID、端点与覆盖的上限 */
export interface ChannelRef {
  channel: string
  id: string
  /** Previous IDs accepted on this channel only. Requests always use the current ID. */
  legacyIds?: string[]
  /** Route this unprefixed ID and the canonical ID to this billing channel in MCP. */
  bindUnprefixedId?: true
  endpoint?: string
  limits?: ModelLimits
  /**
   * 这个渠道内 ID 的官方来源。
   *
   * 同一模型在不同渠道的 ID 可能来自不同的官方页面（例如方舟按量渠道在模型列表页，
   * 套餐渠道在套餐概览页），渠道级来源让每个 ID 都能指回自己核对过的那一页。
   */
  source?: ModelSource
  /**
   * 官方公布的这个渠道的下线日期，其他渠道继续供应时用。
   * 整个模型下线写声明的 `lifecycle`；渠道下线之后删掉这个渠道条目。
   */
  sunsetOn?: string
  /** 这个渠道里该模型只给内置 Agent 用（同一模型在别的渠道可以是普通生成模型）。 */
  agentOnly?: true
  /** Requires a team subscription on this channel. */
  teamOnly?: true
  /** 这个渠道里该模型的显示名；不填用声明的 `title`。 */
  title?: string
  /** 这个渠道里该模型的说明；不填用声明的 `description`。 */
  description?: string
  /** 这个渠道里该模型的对话特性；不填用声明的 `features`。 */
  features?: ModelFeature[]
  /** 这个渠道里该模型的上下文窗口（输入 + 输出的总 token 数）；不填用声明的 `contextWindow`。 */
  contextWindow?: number
  /** 这个渠道里该模型单次最多输出的 token 数；不填用声明的 `maxOutputTokens`。 */
  maxOutputTokens?: number
  /** 这个渠道里该模型单次最多接受的输入 token 数；不填用声明的 `maxInputTokens`。 */
  maxInputTokens?: number
  /**
   * 同一个接口路径下平台有多种请求体形态时，声明用这个名字指明用哪一种。
   *
   * core 只当字符串承载，不解释它的取值；各平台包自己定义有哪些名字。
   * 不填按接口路径判断。
   */
  protocol?: string
  /** 这个渠道不支持 `optionsSchema` 里的这些参数：派生出的模型信息里不展示。 */
  omitOptions?: string[]
  /**
   * 在这个渠道里，该模型是它所有能力的默认模型（渠道级默认）。
   *
   * 同一能力在不同渠道需要不同默认时用它，例如按量渠道和套餐渠道上架的型号不同。
   * 渠道级默认优先于声明级的 `default: true`；规则见决策记录 0006。
   */
  default?: true
}

/** 官方别名（同模型的多个官方 ID）与简称（pro / flash / wan） */
export interface ModelAliases {
  official?: string[]
  short?: string[]
}

export interface ModelDeclaration extends Omit<
  ModelSpec,
  'capabilities' | 'deprecated' | 'options'
> {
  /** 规范 ID：厂商/模型，用来去重和跨渠道对比 */
  canonicalId: string
  capabilities: NormalizedCapability[]
  channels: ChannelRef[]
  aliases: ModelAliases
  lifecycle: Lifecycle
  source: ModelSource
  /**
   * 声明级默认：在它的所有渠道里，该模型都是它所有能力的默认模型。
   * 只有 `active` 的模型能带这个标记；某个渠道另有渠道级默认（`ChannelRef.default`）时，
   * 以渠道级为准。没有任何默认标记就没有默认模型，不按声明顺序兜底。
   * 这样「谁是默认」写在声明数据里，适配器和消费方都不用自己写死。
   */
  default?: true
  /** 模型专属参数的 JSON Schema（声明是纯数据，不写 zod 对象） */
  optionsSchema?: Record<string, unknown>
  /** 只有一家平台有的能力，走 native(op, params) */
  native?: NativeOperationName[]
  /** Long-lived protocols use a session instead of submit/poll. */
  session?: 'realtime-voice'
  voices?: VoicePreset[]
}

export const LIFECYCLE_STATUSES: LifecycleStatus[] = [
  'active',
  'superseded',
  'sunsetting',
  'closed-to-new-accounts',
  'retired',
]

export function isSelectable(model: ModelDeclaration): boolean {
  return model.lifecycle.status !== 'retired'
}

/** 默认模型由 core 统一选，只能选 active 状态 */
export function canBeDefault(model: ModelDeclaration): boolean {
  return model.lifecycle.status === 'active'
}

export function lifecycleNotice(model: ModelDeclaration): string | null {
  const notices = [
    statusNotice(model),
    ...model.channels.map(({ channel, sunsetOn }) =>
      sunsetOn ? `${channel} 渠道 ${sunsetOn} 下线` : null,
    ),
  ].filter(Boolean)
  return notices.length ? notices.join('；') : null
}

function statusNotice(model: ModelDeclaration): string | null {
  const { status, by, sunsetOn, since } = model.lifecycle
  switch (status) {
    case 'superseded':
      return by ? `官方已推荐更新的型号 ${by}` : '官方已推荐更新的型号'
    case 'sunsetting':
      return sunsetOn ? `官方已宣布 ${sunsetOn} 下线` : '官方已宣布即将下线'
    case 'closed-to-new-accounts':
      return since ? `自 ${since} 起不再向新账号开放` : '不再向新账号开放'
    case 'retired':
      return '官方已下线，旧引用可以打开但不能运行'
    default:
      return null
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** 声明自检：返回问题列表，空数组表示合法 */
export function validateDeclaration(model: ModelDeclaration): string[] {
  const problems: string[] = []
  if (!model.canonicalId?.includes('/')) problems.push('canonicalId 应为 厂商/模型')
  if (!model.title) problems.push('缺少 title')
  if (!model.capabilities.length && !model.native?.length && !model.session)
    problems.push('没有声明能力')
  if (model.channels.length === 0) problems.push('至少要有一个渠道')
  if (!model.source?.url?.startsWith('https://')) problems.push('source.url 缺失或不是 https 链接')
  if (!model.source?.checkedAt || !DATE.test(model.source.checkedAt)) {
    problems.push('source.checkedAt 应为 YYYY-MM-DD')
  }
  if (!model.lifecycle?.source?.url) problems.push('lifecycle.source.url 缺失')
  if (!DATE.test(model.lifecycle?.source?.checkedAt ?? '')) {
    problems.push('lifecycle.source.checkedAt 应为 YYYY-MM-DD')
  }
  if (!LIFECYCLE_STATUSES.includes(model.lifecycle?.status)) problems.push('未知的生命周期状态')
  if (model.lifecycle?.status === 'superseded' && !model.lifecycle.by) {
    problems.push('superseded 需要记录 by')
  }
  const channelDefaults = model.channels.filter((channel) => channel.default === true)
  if (model.channels.filter((channel) => channel.bindUnprefixedId).length > 1)
    problems.push('同一模型的无前缀 ID 只能绑定一个渠道')
  if (
    (model.default === true || channelDefaults.length > 0) &&
    model.lifecycle?.status !== 'active'
  ) {
    problems.push('非 active 模型不能当默认模型')
  }
  if (model.default === true && channelDefaults.length > 0) {
    problems.push('已有声明级 default，渠道上的 default 是重复标记')
  }
  for (const channel of model.channels) {
    if (!channel.channel || !channel.id) problems.push('渠道缺少 channel 或 id')
    if (channel.sunsetOn !== undefined) {
      if (!DATE.test(channel.sunsetOn)) problems.push('渠道的 sunsetOn 应为 YYYY-MM-DD')
      if (channel.default === true || model.default === true)
        problems.push('即将下线的渠道不能当默认')
    }
  }
  const tokenFields: Array<[string, number | undefined]> = [
    ['contextWindow', model.contextWindow],
    ['maxOutputTokens', model.maxOutputTokens],
    ['maxInputTokens', model.maxInputTokens],
    ...model.channels.flatMap((channel): Array<[string, number | undefined]> => [
      [`${channel.channel}.contextWindow`, channel.contextWindow],
      [`${channel.channel}.maxOutputTokens`, channel.maxOutputTokens],
      [`${channel.channel}.maxInputTokens`, channel.maxInputTokens],
    ]),
  ]
  for (const [name, value] of tokenFields) {
    if (value !== undefined && (!Number.isInteger(value) || value <= 0)) {
      problems.push(`${name} 应为正整数`)
    }
  }
  // 按每个渠道的生效值检查（渠道覆盖优先，模型级兜底），不让别的渠道的窗口替它满足要求
  const effective = model.channels.length
    ? model.channels.map((channel) => ({
        // 渠道没覆盖任何一项时问题出在模型级，不按渠道重复报告
        name:
          channel.contextWindow === undefined &&
          channel.maxOutputTokens === undefined &&
          channel.maxInputTokens === undefined
            ? ''
            : `${channel.channel}.`,
        window: channel.contextWindow ?? model.contextWindow,
        output: channel.maxOutputTokens ?? model.maxOutputTokens,
        input: channel.maxInputTokens ?? model.maxInputTokens,
      }))
    : [
        {
          name: '',
          window: model.contextWindow,
          output: model.maxOutputTokens,
          input: model.maxInputTokens,
        },
      ]
  for (const { name, window, output, input } of effective) {
    const problem = `${name}声明了 maxOutputTokens 就应同时声明 contextWindow`
    if (output !== undefined && window === undefined && !problems.includes(problem)) {
      problems.push(problem)
    }
    const inputProblem = `${name}声明了 maxInputTokens 就应同时声明 contextWindow`
    if (input !== undefined && window === undefined && !problems.includes(inputProblem)) {
      problems.push(inputProblem)
    }
    if (input !== undefined && window !== undefined && input > window) {
      problems.push(`${name}maxInputTokens 不应超过 contextWindow`)
    }
  }
  return problems
}

/** 消费方用 `渠道:渠道内ID` 选模型；也接受规范 ID、官方别名和简称 */
export interface ResolvedModel {
  declaration: ModelDeclaration
  channel: ChannelRef
  /** 用户填的、不在声明里的 ID：只做宽松校验 */
  custom?: string
}

/** 渠道内 ID、旧 ID、规范 ID 和别名都认。查找会遍历整个目录，这里不分配数组。 */
function matchesModel(
  { canonicalId, aliases }: ModelDeclaration,
  channel: ChannelRef,
  id: string,
): boolean {
  return (
    channel.id === id ||
    canonicalId === id ||
    Boolean(channel.legacyIds?.includes(id)) ||
    Boolean(aliases.official?.includes(id)) ||
    Boolean(aliases.short?.includes(id))
  )
}

export function resolveModel(
  declarations: readonly ModelDeclaration[],
  ref: string,
): ResolvedModel | null {
  const { channel: channelId, model: modelId } = parseModelRef(ref) ?? { model: ref }
  for (const declaration of declarations) {
    for (const channel of declaration.channels) {
      if (channelId !== undefined && channel.channel !== channelId) continue
      if (
        matchesModel(declaration, channel, modelId) ||
        (ref !== modelId && matchesModel(declaration, channel, ref))
      )
        return { declaration, channel }
    }
  }
  return null
}

/** 自定义 ID 透传：只检查和能力相关的通用约束，不查声明 */
export function customModel(ref: string, capability: NormalizedCapability): { custom: string } {
  return { custom: `${capability}:${ref}` }
}

/**
 * 选默认模型：只认显式标了默认的 active 模型。
 *
 * 优先级（决策记录 0006）：
 * 1. 渠道级默认：渠道条目上写了 `default: true`；
 * 2. 声明级默认：声明上写了 `default: true`，作用于它的所有渠道。
 *
 * 传了 `channel` 时按上面的顺序在该渠道里选。没传时先选声明级默认，
 * 没有再取声明顺序里第一个渠道级默认；平台有多个渠道时调用方应传渠道。
 *
 * 没有标记就没有默认——调用方必须显式传模型，工具说明里给出原因（生命周期提示）。
 * 绝不用「声明顺序第一个 active」兜底：那是隐式约定，会随声明增删而漂移，
 * 也可能挑到非主渠道或非 active 的模型。
 */
export function selectDefaultModel(
  declarations: readonly ModelDeclaration[],
  capability: NormalizedCapability,
  channel?: string,
): ResolvedModel | null {
  const eligible = declarations.filter(
    (declaration) => canBeDefault(declaration) && declaration.capabilities.includes(capability),
  )
  const matches = (item: ChannelRef) => !channel || item.channel === channel
  const channelLevel = (): ResolvedModel | null => {
    for (const declaration of eligible) {
      const found = declaration.channels.find((item) => item.default === true && matches(item))
      if (found) return { declaration, channel: found }
    }
    return null
  }
  const declarationLevel = (): ResolvedModel | null => {
    for (const declaration of eligible) {
      if (declaration.default !== true) continue
      const found = declaration.channels.find(matches)
      if (found) return { declaration, channel: found }
    }
    return null
  }
  return channel ? (channelLevel() ?? declarationLevel()) : (declarationLevel() ?? channelLevel())
}

/**
 * 某个 native 操作专用的模型。
 *
 * 只有一家平台有的能力（重排序、数字人、视频编辑……）在 0003 里没有归一化能力，
 * 声明用 `native` 字段标记它属于哪个操作，适配器与 MCP 从这里取默认模型。
 */
export function selectNativeModel(
  declarations: readonly ModelDeclaration[],
  op: NativeOperationName,
  channel?: string,
): ResolvedModel | null {
  const candidates = declarations.filter(
    (declaration) => declaration.native?.includes(op) && canBeDefault(declaration),
  )
  for (const declaration of candidates) {
    const found = declaration.channels.find((item) => !channel || item.channel === channel)
    if (found) return { declaration, channel: found }
  }
  return null
}

/**
 * 同一渠道同一能力：渠道级默认最多一个，声明级默认也最多一个。
 *
 * 渠道级默认压过声明级默认是设计内的优先关系，不算冲突。
 * 返回冲突的「渠道:能力」列表；声明自检与单测都用它。
 */
export function defaultConflicts(declarations: readonly ModelDeclaration[]): string[] {
  const seen = new Map<string, string>()
  const conflicts: string[] = []
  for (const declaration of declarations) {
    for (const channel of declaration.channels) {
      const level =
        channel.default === true ? '渠道级' : declaration.default === true ? '声明级' : null
      if (!level) continue
      for (const capability of declaration.capabilities) {
        const key = `${channel.channel}:${capability}`
        const slot = `${level}:${key}`
        const owner = seen.get(slot)
        if (owner && owner !== declaration.canonicalId) {
          const label = `${key}（${level}默认：${owner} 与 ${declaration.canonicalId}）`
          if (!conflicts.includes(label)) conflicts.push(label)
        } else {
          seen.set(slot, declaration.canonicalId)
        }
      }
    }
  }
  return conflicts
}

/**
 * `ModelInfo.deprecated` 的语义：停止新购（closed-to-new-accounts）、官方宣布下线（sunsetting）
 * 与已下线（retired）都算弃用，目录里置后；active / superseded 不算。
 */
const DEPRECATED_STATUSES: readonly LifecycleStatus[] = [
  'sunsetting',
  'closed-to-new-accounts',
  'retired',
]

/** ModelInfo 视图：从声明 + 渠道派生，消费方不用自己写 */
export function toModelInfo(declaration: ModelDeclaration, channel?: ChannelRef): ModelInfo {
  const optionsSchema = channelOptionsSchema(declaration.optionsSchema, channel?.omitOptions)
  const capabilities = declaration.capabilities.filter((item): item is Capability =>
    isLegacyCapability(item),
  )
  return {
    id: channel?.id ?? declaration.channels[0]?.id ?? declaration.canonicalId,
    title: channel?.title ?? declaration.title,
    capabilities,
    ...((channel?.description ?? declaration.description)
      ? { description: channel?.description ?? declaration.description }
      : {}),
    ...((channel?.features ?? declaration.features)
      ? { features: channel?.features ?? declaration.features }
      : {}),
    ...((channel?.contextWindow ?? declaration.contextWindow) !== undefined
      ? { contextWindow: channel?.contextWindow ?? declaration.contextWindow }
      : {}),
    ...((channel?.maxOutputTokens ?? declaration.maxOutputTokens) !== undefined
      ? { maxOutputTokens: channel?.maxOutputTokens ?? declaration.maxOutputTokens }
      : {}),
    ...((channel?.maxInputTokens ?? declaration.maxInputTokens) !== undefined
      ? { maxInputTokens: channel?.maxInputTokens ?? declaration.maxInputTokens }
      : {}),
    ...(declaration.limits || channel?.limits
      ? { limits: { ...declaration.limits, ...channel?.limits } }
      : {}),
    ...(declaration.voices ? { voices: declaration.voices } : {}),
    ...(optionsSchema ? { optionsSchema } : {}),
    ...(declaration.agentOnly || channel?.agentOnly ? { agentOnly: true } : {}),
    ...(declaration.teamOnly || channel?.teamOnly ? { teamOnly: true } : {}),
    ...(channel?.sunsetOn || DEPRECATED_STATUSES.includes(declaration.lifecycle.status)
      ? { deprecated: true as const }
      : {}),
  }
}

/** 去掉渠道不支持的参数（含 required 里的同名项）。 */
function channelOptionsSchema(
  schema: Record<string, unknown> | undefined,
  omit: string[] | undefined,
): Record<string, unknown> | undefined {
  if (!schema || !omit?.length) return schema
  const properties = Object.fromEntries(
    Object.entries((schema.properties ?? {}) as Record<string, unknown>).filter(
      ([key]) => !omit.includes(key),
    ),
  )
  const required = Array.isArray(schema.required)
    ? schema.required.filter((key) => !omit.includes(String(key)))
    : undefined
  return { ...schema, properties, ...(required ? { required } : {}) }
}

function isLegacyCapability(value: string): value is Capability {
  return [
    'text.chat',
    'image.generate',
    'image.edit',
    'image.process',
    'video.generate',
    'audio.speech',
    'audio.music',
    'audio.sfx',
    'audio.transcribe',
  ].includes(value)
}

/** 模型注册表：一处注册，表单、预检、MCP 工具 schema 都从这里派生 */
export class ModelRegistry {
  private readonly declarations: ModelDeclaration[] = []

  add(...models: ModelDeclaration[]): this {
    for (const model of models) {
      const problems = validateDeclaration(model)
      if (problems.length > 0) {
        throw new Error(`模型声明 ${model.canonicalId} 不合法：${problems.join('；')}`)
      }
      this.declarations.push(model)
    }
    return this
  }

  all(): readonly ModelDeclaration[] {
    return this.declarations
  }

  resolve(ref: string): ResolvedModel | null {
    return resolveModel(this.declarations, ref)
  }

  defaultFor(capability: NormalizedCapability, channel?: string): ResolvedModel | null {
    return selectDefaultModel(this.declarations, capability, channel)
  }

  list(capability?: NormalizedCapability, channel?: string): ModelDeclaration[] {
    return this.declarations.filter(
      (model) =>
        (!capability || model.capabilities.includes(capability)) &&
        (!channel || model.channels.some((item) => item.channel === channel)),
    )
  }

  /** 别名冲突检查：一个别名只能指向一个规范 ID */
  aliasConflicts(): string[] {
    const owners = new Map<string, string>()
    const conflicts: string[] = []
    for (const model of this.declarations) {
      for (const alias of [
        ...(model.aliases.official ?? []),
        ...(model.aliases.short ?? []),
        ...model.channels.flatMap((channel) => channel.legacyIds ?? []),
      ]) {
        const owner = owners.get(alias)
        if (owner && owner !== model.canonicalId) conflicts.push(alias)
        else owners.set(alias, model.canonicalId)
      }
    }
    return conflicts
  }
}
