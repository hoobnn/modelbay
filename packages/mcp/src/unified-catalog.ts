/**
 * 统一入口的模型目录：把各平台已启用渠道里的模型按任务归类，供查找和路由。
 * 厂商、能力和限制都从声明派生，不另外维护一份。
 */
import {
  isSelectable,
  lifecycleNotice,
  modelRef,
  modelVendor,
  resolveModel,
  selectDefaultModel,
} from 'modelbay'
import type { ModelDeclaration, ModelVendor, UnifiedTask } from 'modelbay'
import { modelOptions } from './generate'
import type { GeneratedTool, GeneratedToolSet, ServerHandlers, ToolGroup } from './types'
import { TASKS, TASK_NAMES, type Feature } from './unified-tools'

export interface UnifiedPlatform {
  key: string
  title: string
  /** 已配置密钥的渠道，按优先顺序。 */
  channels: readonly string[]
  set: GeneratedToolSet
  groups: readonly ToolGroup[]
  handlers: ServerHandlers
  /** 还缺的密钥名；为空表示已启用。 */
  missing: readonly string[]
}

export interface CatalogEntry {
  platform: UnifiedPlatform
  /** `渠道:ID`，调用时使用。 */
  ref: string
  channel: string
  /** 同一模型在其他已启用渠道的写法。 */
  otherRefs: readonly string[]
  title: string
  vendor: ModelVendor
  /** 不选模型的平台操作（如按音色槽位复刻）没有声明。 */
  model?: ModelDeclaration
  tools: ReadonlyMap<UnifiedTask, GeneratedTool>
}

function voiceTask(model: ModelDeclaration, task: UnifiedTask): boolean {
  const speech = model.limits?.speech
  if (task === 'voice_clone') return Boolean(speech?.voiceClone)
  return task === 'voice_design' && Boolean(speech?.voiceDesign)
}

/** 承接某个任务的平台工具里，哪一个适用于这个模型。 */
function toolFor(
  task: UnifiedTask,
  tools: readonly GeneratedTool[],
  model: ModelDeclaration,
  dedicatedOps: ReadonlySet<string>,
): GeneratedTool | undefined {
  const own = (model.native ?? []).filter((op) => dedicatedOps.has(op))
  const candidates = tools.filter((tool) => tool.unified?.task === task)
  const dedicated = candidates.find(
    ({ route }) => route.kind === 'native' && own.some((op) => op === route.op),
  )
  // 专用模型只走自己的操作：如文件转写、视频编辑、重排模型不进通用工具
  if (dedicated || own.length) return dedicated
  const general = candidates.find(
    ({ route }) => route.kind !== 'native' || !dedicatedOps.has(route.op),
  )
  if (!general) return undefined
  const capable = model.capabilities.some((item) => TASKS[task].capabilities.includes(item))
  return capable || voiceTask(model, task) ? general : undefined
}

export function buildCatalog(platforms: readonly UnifiedPlatform[]): CatalogEntry[] {
  return platforms.flatMap((platform) => {
    const tools = platform.set.all.filter((tool) => tool.unified)
    const models = (platform.set.declaredModels ?? []).filter(isSelectable)
    const declaredOps = new Set<string>(models.flatMap((model) => model.native ?? []))
    // 有专用模型的操作；没有专用模型的（如百炼的同步识别）按能力匹配
    const dedicatedOps = new Set(
      tools.flatMap(({ route }) =>
        route.kind === 'native' && declaredOps.has(route.op) ? [route.op] : [],
      ),
    )
    const entries: CatalogEntry[] = []
    for (const model of models) {
      const refs = platform.channels.flatMap((channel) =>
        model.channels
          .filter((item) => item.channel === channel)
          .map((item) => ({ channel, ref: modelRef(channel, item.id) })),
      )
      const matched = new Map(
        TASK_NAMES.flatMap((task) => {
          const tool = toolFor(task, tools, model, dedicatedOps)
          return tool ? [[task, tool] as const] : []
        }),
      )
      const first = refs[0]
      if (!first || !matched.size) continue
      entries.push({
        platform,
        ...first,
        otherRefs: refs.slice(1).map((item) => item.ref),
        title: model.title,
        vendor: modelVendor(model),
        model,
        tools: matched,
      })
    }
    // 不选模型、也没有模型声明这项能力的操作，用平台服务名占一个条目
    for (const tool of tools) {
      const task = tool.unified!.task
      if (tool.unified!.modelParam !== null || entries.some((entry) => entry.tools.has(task)))
        continue
      const channel = platform.channels[0]!
      entries.push({
        platform,
        channel,
        ref: modelRef(channel, task.replace('_', '-')),
        otherRefs: [],
        title: `${platform.title} ${TASKS[task].tool}`,
        vendor: { name: platform.title, aliases: [platform.key] },
        tools: new Map([[task, tool]]),
      })
    }
    return entries
  })
}

export function findEntry(catalog: readonly CatalogEntry[], ref: string): CatalogEntry | undefined {
  const given = ref.trim()
  const exact = catalog.find((entry) => entry.ref === given)
  if (exact) return exact
  const other = catalog.find((entry) => entry.otherRefs.includes(given))
  if (other) return { ...other, ref: given, channel: given.slice(0, given.indexOf(':')) }
  return catalog.find((entry) => entry.model && resolveModel([entry.model], given))
}

export function isDefault(entry: CatalogEntry, task: UnifiedTask): boolean {
  const { model } = entry
  if (!model) return false
  const siblings = entry.platform.set.declaredModels ?? []
  return TASKS[task].capabilities.some(
    (capability) =>
      selectDefaultModel(siblings, capability as never, entry.channel)?.declaration.canonicalId ===
      model.canonicalId,
  )
}

export function hasFeature(entry: CatalogEntry, feature: Feature): boolean {
  const limits = entry.model?.limits
  switch (feature) {
    case 'first_frame':
      return Boolean(limits?.videoModes?.includes('image'))
    case 'first_last_frame':
      return Boolean(limits?.videoModes?.includes('frames'))
    case 'reference_image':
      return Boolean(limits?.references?.max)
    case 'reference_video':
      return Boolean(limits?.referenceMedia?.video)
    case 'reference_audio':
      return Boolean(limits?.referenceMedia?.audio)
    case 'vision':
      return Boolean(entry.model?.features?.includes('vision'))
    case 'voice_clone':
      return entry.tools.has('voice_clone')
  }
}

/** 一行里的关键限制，按任务只列有用的。 */
export function summary(entry: CatalogEntry, task: UnifiedTask): string {
  const { model } = entry
  const limits = model?.limits
  const parts: string[] = []
  const visual = task === 'image' || task === 'video' || task === 'video_edit'
  if (task === 'video') {
    const modes = {
      text: '文生',
      image: '首帧',
      lastFrame: '尾帧',
      frames: '首尾帧',
      reference: '',
    }
    parts.push(...(limits?.videoModes ?? []).map((mode) => modes[mode]).filter(Boolean))
  }
  if (visual && limits?.references?.max) parts.push(`参考图≤${limits.references.max}`)
  if (task === 'video' && limits?.referenceMedia?.video)
    parts.push(`参考视频≤${limits.referenceMedia.video}`)
  if (task === 'video' && limits?.referenceMedia?.audio)
    parts.push(`参考音频≤${limits.referenceMedia.audio}`)
  if ((task === 'video' || task === 'audio') && limits?.duration)
    parts.push(`${limits.duration.min}–${limits.duration.max} 秒`)
  if (visual && limits?.resolutions?.length) parts.push(limits.resolutions.join('/'))
  if (task === 'image' && (limits?.count?.max ?? 1) > 1) parts.push(`一次≤${limits!.count!.max} 张`)
  if (task === 'chat' && hasFeature(entry, 'vision')) parts.push('看图')
  if (task === 'speech' && entry.model?.voices?.length)
    parts.push(`${entry.model.voices.length} 个预置音色`)
  if (task === 'speech' && hasFeature(entry, 'voice_clone')) parts.push('可复刻音色')
  const names = model ? modelOptions(model) : []
  if (names.length)
    parts.push(`专属参数 ${names.slice(0, 6).join(',')}${names.length > 6 ? '…' : ''}`)
  const required = entry.tools.get(task)?.unified?.required
  if (required?.length) parts.push(`须给 options.${required.join('、')}`)
  const notice = model ? lifecycleNotice(model) : undefined
  if (notice) parts.push(notice)
  return parts.join('、')
}

/** 供关键词匹配的文本：名称、ID、别名和专属参数（含可选值）。 */
export function searchText(entry: CatalogEntry): string {
  const { model } = entry
  return [
    entry.ref,
    ...entry.otherRefs,
    entry.title,
    entry.vendor.name,
    ...entry.vendor.aliases,
    model?.canonicalId,
    model?.description,
    ...(model?.aliases.official ?? []),
    ...(model?.aliases.short ?? []),
    model?.optionsSchema ? JSON.stringify(model.optionsSchema.properties) : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

/** 厂商筛选只看名称，不看说明文字，避免说明里提到别家时误中。 */
export function vendorText(entry: CatalogEntry): string {
  return [
    entry.vendor.name,
    ...entry.vendor.aliases,
    entry.ref,
    entry.title,
    entry.model?.canonicalId,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}
