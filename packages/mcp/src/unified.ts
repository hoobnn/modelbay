/**
 * 统一入口的处理器：查模型、看参数、按任务调用，再交给所选平台的处理器执行。
 *
 * 这一层只做选模型、参数改名和提交前核对。素材、落盘、任务轮询和上游请求都由平台处理器完成，
 * 两种启动方式因此行为一致。平台差异写在平台包的 `ToolSpec.unified`，这里不按平台分支。
 */
import { modelLimitsText, modelParamsProblem, ProviderError } from 'modelbay'
import type { ModelInfo, UnifiedTask } from 'modelbay'
import { z } from 'zod'
import { deriveAnnotations } from './derive'
import { compactTool, modelOptions } from './generate'
import { createSkillCatalog } from './skills'
import type { CallToolResult, GeneratedTool, MCPTool, ServerHandlers, ServerInfo } from './types'
import {
  buildCatalog,
  findEntry,
  hasFeature,
  isDefault,
  searchText,
  summary,
  vendorText,
  type CatalogEntry,
  type UnifiedPlatform,
} from './unified-catalog'
import {
  DESCRIBE_MODEL,
  FIND_MODELS,
  GET_JOB,
  listVoicesTool,
  TASKS,
  TASK_NAMES,
  taskSchema,
  type Feature,
} from './unified-tools'

type Args = Record<string, unknown>

export interface UnifiedOptions {
  platforms: readonly UnifiedPlatform[]
  serverInfo: ServerInfo
  /** 只提供这些工具，平台专属工具写带前缀的名字；find_models、describe_model、get_job 始终保留。 */
  tools?: readonly string[]
  /** 提供哪些平台专属工具：`平台.工具`、`平台` 或 `none`；不设就全部提供。 */
  platformTools?: readonly string[]
  /** `任务=渠道:ID`。 */
  defaultModels?: readonly string[]
  skills?: readonly string[]
  warn?(message: string): void
}

const DEFAULT_LIMIT = 10
const MAX_LIMIT = 50
const VOICE_PREVIEW = 12
const VOICE_LIMIT = 50
/** 翻页上限，防止上游一直返回满页。 */
const VOICE_PAGES = 20
/** 由本层处理、不算模型参数的字段。 */
const PLUMBING = ['model', 'target_model', 'wait', 'out_dir', 'output_directory', 'parameters']

const reply = (value: unknown): CallToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
  ...(typeof value === 'string' ? {} : { structuredContent: value }),
})

const invalid = (message: string): never => {
  throw new ProviderError('invalid_input', message)
}

type Schema = Parameters<typeof z.fromJSONSchema>[0]

function problems(validator: z.ZodType, value: unknown): string | undefined {
  const parsed = validator.safeParse(value)
  return parsed.success
    ? undefined
    : parsed.error.issues
        .map((issue) => `${issue.path.join('.')} ${issue.message}`.trim())
        .join('；')
}

/** 平台工具接受哪个字段；不支持时返回 undefined。 */
function targetOf(tool: GeneratedTool, name: string): string | undefined {
  const mapped = tool.unified?.params?.[name]
  if (mapped) return mapped
  return name in (tool.inputSchema.properties ?? {}) ? name : undefined
}

/** `T | null` 只表示可省略，对调用方没有信息量；带 `required` 的参数也不再给默认值。 */
function plainSchema({ title: _title, ...schema }: Args, mandatory: boolean): Args {
  const choices = schema.anyOf as Args[] | undefined
  const single = choices?.filter((item) => item.type !== 'null')
  const { anyOf: _anyOf, ...rest } = schema
  const out: Args = single?.length === 1 ? { ...rest, ...single[0] } : schema
  if (out.default === null || mandatory) delete out.default
  return out
}

interface TaskOptions {
  schemas: Record<string, Args>
  validator: z.ZodType
}

/** 目录在启动后不变，专属参数和校验器按模型和任务只生成一次。 */
const taskOptionsCache = new WeakMap<CatalogEntry, Map<UnifiedTask, TaskOptions>>()

function taskOptions(entry: CatalogEntry, task: UnifiedTask): TaskOptions {
  let tasks = taskOptionsCache.get(entry)
  if (!tasks) taskOptionsCache.set(entry, (tasks = new Map()))
  let options = tasks.get(task)
  if (!options) {
    const schemas = optionSchemas(entry, task)
    options = {
      schemas,
      validator: z.fromJSONSchema({ type: 'object', properties: schemas } as Schema),
    }
    tasks.set(task, options)
  }
  return options
}

/** 所选模型的专属参数：平台工具里没被通用参数占用的字段，加上模型自己声明的。 */
function optionSchemas(entry: CatalogEntry, task: UnifiedTask): Record<string, Args> {
  const tool = entry.tools.get(task)!
  const taken = new Set([
    ...PLUMBING,
    ...Object.keys(TASKS[task].properties).flatMap((name) => targetOf(tool, name) ?? []),
  ])
  const own = (entry.model?.optionsSchema?.properties ?? {}) as Record<string, Args>
  const declared = entry.model ? modelOptions(entry.model) : []
  const out: Record<string, Args> = {}
  for (const [name, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
    if (taken.has(name)) continue
    if (tool.modelOptions?.includes(name) && !declared.includes(name)) continue
    out[name] = plainSchema(own[name] ?? schema, tool.unified!.required?.includes(name) ?? false)
  }
  return out
}

function parseDefaults(options: UnifiedOptions, catalog: readonly CatalogEntry[]) {
  const defaults = new Map<UnifiedTask, string>()
  for (const item of options.defaultModels ?? []) {
    const [task = '', ref = ''] = item.split(/=(.*)/s).map((part) => part.trim())
    const entry = findEntry(catalog, ref)
    if (TASK_NAMES.includes(task as UnifiedTask) && entry?.tools.has(task as UnifiedTask))
      defaults.set(task as UnifiedTask, entry.ref)
    else options.warn?.(`忽略默认模型 ${item}：任务或模型不可用`)
  }
  return defaults
}

/** 平台专属工具的定义。去掉只表示可省略的 null；帮助和模型清单工具不在统一入口里，不提它们。 */
function extraDefinition(name: string, platform: UnifiedPlatform, tool: GeneratedTool): MCPTool {
  const compact = compactTool(tool)
  const properties = Object.fromEntries(
    Object.entries(compact.inputSchema.properties ?? {}).map(([key, schema]) => [
      key,
      {
        ...(schema.title && !schema.description ? { title: schema.title } : {}),
        ...plainSchema(schema, false),
        ...(key === 'model' ? { description: '渠道:模型 ID' } : {}),
      },
    ]),
  )
  return {
    ...compact,
    name,
    description: `[${platform.title}] ${compact.description}`,
    inputSchema: { ...compact.inputSchema, properties },
  }
}

/** 统一入口没有对应任务的平台工具，按平台加前缀，避免重名。 */
function platformTools(options: UnifiedOptions) {
  const selected = options.platformTools && new Set(options.platformTools)
  const enabled = new Map<string, { platform: UnifiedPlatform; tool: GeneratedTool }>()
  const disabled: string[] = []
  const gated: string[] = []
  for (const platform of options.platforms) {
    if (platform.missing.length) continue
    for (const tool of platform.set.all) {
      if (tool.unified || tool.voices || tool.platformOnly || tool.route.kind === 'local') continue
      const id = `${platform.key}.${tool.name}`
      const name = `${platform.key.replaceAll('-', '_')}_${tool.name}`
      const offered = selected
        ? selected.has(platform.key) || selected.has(id)
        : !options.tools || options.tools.includes(name)
      if (!platform.groups.includes(tool.group)) gated.push(`${id}（${tool.group} 组）`)
      else if (offered) enabled.set(name, { platform, tool })
      else disabled.push(id)
    }
  }
  return { enabled, disabled, gated }
}

export function createUnifiedHandlers(options: UnifiedOptions): ServerHandlers {
  const active = options.platforms.filter((platform) => !platform.missing.length)
  const inactive = options.platforms.filter((platform) => platform.missing.length)
  const catalog = buildCatalog(active)
  const inactiveCatalog = buildCatalog(inactive)
  const defaults = parseDefaults(options, catalog)
  const extras = platformTools(options)
  const offered = TASK_NAMES.filter(
    (task) =>
      catalog.some((entry) => entry.tools.has(task)) &&
      (!options.tools || options.tools.includes(TASKS[task].tool)),
  )
  const voicePlatforms = active.filter((platform) => platform.set.all.some((tool) => tool.voices))
  const voiceTool = listVoicesTool(voicePlatforms.map((platform) => platform.key))
  const offersVoices =
    voicePlatforms.length > 0 && (!options.tools || options.tools.includes(voiceTool.name))
  const taskByTool = new Map(offered.map((task) => [TASKS[task].tool, task]))

  const tools: MCPTool[] = [
    { ...FIND_MODELS, annotations: deriveAnnotations('local') },
    { ...DESCRIBE_MODEL, annotations: deriveAnnotations('local') },
    ...offered.map((task) => ({
      name: TASKS[task].tool,
      description: TASKS[task].description,
      inputSchema: taskSchema(task, defaults.get(task)),
      annotations: deriveAnnotations(task === 'rerank' || task === 'embed' ? 'query' : 'generate'),
    })),
    ...(offersVoices ? [{ ...voiceTool, annotations: deriveAnnotations('query') }] : []),
    { ...GET_JOB, annotations: deriveAnnotations('query') },
    ...[...extras.enabled].map(([name, { platform, tool }]) =>
      extraDefinition(name, platform, tool),
    ),
  ]

  function overview(): string {
    const lines = offered.map((task) => {
      const entries = catalog.filter((entry) => entry.tools.has(task))
      const vendors = [...new Set(entries.map((entry) => entry.vendor.name))]
      return `${task}（${TASKS[task].tool}）：${entries.length} 个，${vendors.join('、')}`
    })
    if (active.length)
      lines.unshift(
        '已启用的平台：' +
          active.map((item) => `${item.title}（${item.channels.join('、')}）`).join('、'),
      )
    if (inactive.length)
      lines.push(
        '未启用的平台（缺环境变量）：' +
          inactive.map((item) => `${item.key} 缺 ${item.missing.join('、')}`).join('；'),
      )
    if (extras.disabled.length)
      lines.push(
        `未启用的平台专属工具：${extras.disabled.join('、')}。需要时让用户调整 MODELBAY_MCP_PLATFORM_TOOLS，然后重连。`,
      )
    if (extras.gated.length)
      lines.push(
        `默认关闭的管理工具：${extras.gated.join('、')}。需要时让用户在 MODELBAY_MCP_GROUPS 里加上对应的组，然后重连。`,
      )
    return lines.join('\n')
  }

  function findModels(args: Args): CallToolResult {
    const task = args.task as UnifiedTask | undefined
    if (!Object.keys(args).length) return reply(overview())
    // 没给 task 时跨任务查找，每行注明可用的工具
    const tasksOf = (entry: CatalogEntry) =>
      task ? (entry.tools.has(task) ? [task] : []) : offered.filter((item) => entry.tools.has(item))
    const vendor = String(args.vendor ?? '')
      .trim()
      .toLowerCase()
    const words = String(args.query ?? '')
      .toLowerCase()
      .split(/[\s,，、]+/)
      .filter(Boolean)
    const resolution = String(args.resolution ?? '').toLowerCase()
    const minimum = Number(args.min_duration ?? 0)
    const matches = (entry: CatalogEntry) => {
      const limits = entry.model?.limits
      return (
        tasksOf(entry).length > 0 &&
        (!vendor || vendorText(entry).includes(vendor)) &&
        (!minimum || !limits?.duration || limits.duration.max >= minimum) &&
        (!resolution ||
          !limits?.resolutions ||
          limits.resolutions.some((item) => item.toLowerCase() === resolution)) &&
        ((args.features ?? []) as Feature[]).every((feature) => hasFeature(entry, feature))
      )
    }
    const score = (entry: CatalogEntry) => {
      const content = searchText(entry)
      return words.filter((word) => content.includes(word)).length
    }
    const ranked = catalog
      .filter(matches)
      .map((entry) => ({
        entry,
        score: score(entry),
        preferred: tasksOf(entry).some((item) => isDefault(entry, item)),
      }))
      .sort((a, b) => b.score - a.score || Number(b.preferred) - Number(a.preferred))
    const hits = words.length && ranked[0]?.score ? ranked.filter((item) => item.score) : ranked
    const limit = Math.min(Number(args.limit ?? DEFAULT_LIMIT), MAX_LIMIT)
    const lines = hits.slice(0, limit).map(({ entry, preferred }) =>
      [
        entry.ref,
        entry.title,
        entry.vendor.name,
        summary(entry, tasksOf(entry)[0]!),
        task
          ? ''
          : `用于 ${tasksOf(entry)
              .map((item) => TASKS[item].tool)
              .join('、')}`,
        preferred ? '平台默认' : '',
      ]
        .filter(Boolean)
        .join(' | '),
    )
    if (!hits.length) lines.push('没有符合全部条件的模型，请放宽条件。')
    else if (words.length && !ranked[0]!.score)
      lines.push('没有模型匹配关键词，以上只按其他条件筛选。')
    if (hits.length > limit)
      lines.push(`共 ${hits.length} 个，这里列出 ${limit} 个；可增加条件或调大 limit。`)
    const blocked = inactive
      .map((item) => ({
        item,
        count: inactiveCatalog.filter((entry) => entry.platform === item && matches(entry)).length,
      }))
      .filter(({ count }) => count)
    if (blocked.length)
      lines.push(
        '未启用的平台还有：' +
          blocked
            .map(({ item, count }) => `${item.key} ${count} 个（缺 ${item.missing.join('、')}）`)
            .join('；'),
      )
    return reply(lines.join('\n'))
  }

  function required(ref: unknown): CatalogEntry {
    const given = typeof ref === 'string' ? ref : ''
    return (
      findEntry(catalog, given) ??
      invalid(`没有可用的模型 ${given}，请用 find_models 查找并使用返回的 ID`)
    )
  }

  function describeModel(args: Args): CallToolResult {
    const entry = required(args.model)
    const { model } = entry
    const limits = model?.limits
    const channel = model?.channels.find((item) => item.channel === entry.channel)
    const voices = model?.voices ?? []
    const shown = args.all_voices === true ? voices : voices.slice(0, VOICE_PREVIEW)
    const notice = channel?.teamOnly ? '仅团队版可用' : undefined
    return reply({
      model: entry.ref,
      title: entry.title,
      vendor: entry.vendor.name,
      ...(model?.description ? { description: model.description } : {}),
      ...(entry.otherRefs.length ? { other_channels: entry.otherRefs } : {}),
      ...(notice ? { notice } : {}),
      ...(limits
        ? {
            limits: model ? modelLimitsText(model) : undefined,
            modes: limits.videoModes,
            reference_media: limits.referenceMedia,
            default_resolution: limits.defaultResolution,
          }
        : {}),
      ...(voices.length
        ? {
            voices: shown.map((voice) => `${voice.id}（${voice.title}）`),
            ...(shown.length < voices.length
              ? { voices_note: `共 ${voices.length} 个，传 all_voices 列出全部` }
              : {}),
          }
        : {}),
      tools: Object.fromEntries(
        [...entry.tools]
          .filter(([task]) => offered.includes(task))
          .map(([task, tool]) => {
            const unsupported = Object.keys(TASKS[task].properties).filter(
              (name) => !targetOf(tool, name),
            )
            return [
              TASKS[task].tool,
              {
                options: taskOptions(entry, task).schemas,
                ...(tool.unified?.required ? { required_options: tool.unified.required } : {}),
                ...(tool.unified?.notes ? { notes: tool.unified.notes } : {}),
                ...(unsupported.length ? { unsupported } : {}),
              },
            ]
          }),
      ),
    })
  }

  /** 分辨率忽略大小写；模型没有这一档或没有这个选项时直接说明，不让平台静默忽略。 */
  function checkLimits(entry: CatalogEntry, task: UnifiedTask, given: Args): Args {
    const { model } = entry
    const limits = model?.limits
    if (!model || !limits) return given
    const out = { ...given }
    if (task === 'image' || task === 'video') {
      if (given.resolution !== undefined) {
        const wanted = String(given.resolution).toLowerCase()
        const tiers = limits.resolutions
        out.resolution =
          tiers?.find((item) => item.toLowerCase() === wanted) ??
          invalid(
            tiers
              ? `${entry.title} 不支持分辨率 ${wanted}，可选 ${tiers.join('、')}`
              : `${entry.title} 没有分辨率档位${'size' in taskOptions(entry, task).schemas ? '，请用 options.size 指定宽x高' : ''}`,
          )
      }
      if (
        given.aspect_ratio !== undefined &&
        !limits.aspectRatios?.includes(String(given.aspect_ratio))
      )
        invalid(
          limits.aspectRatios
            ? `${entry.title} 不支持画幅 ${String(given.aspect_ratio)}，可选 ${limits.aspectRatios.join('、')}`
            : `${entry.title} 不能指定画幅`,
        )
    }
    const problem = modelParamsProblem(
      { ...model, id: model.id } as unknown as ModelInfo,
      TASKS[task].capabilities[0] as never,
      { ...given, aspectRatio: given.aspect_ratio },
    )
    if (problem) invalid(problem)
    return out
  }

  /** 任务 ID 带上渠道，重启后仍能找到原平台。 */
  function withJobRef(result: CallToolResult, channel: string): CallToolResult {
    const value = result.structuredContent as Args | undefined
    const id = value?.job_id ?? value?.task_id
    if (!value || typeof id !== 'string' || !id) return result
    const { task_id: _task, ...rest } = value
    const next = { ...rest, job_id: id.startsWith(`${channel}:`) ? id : `${channel}:${id}` }
    const [, ...blocks] = result.content
    return {
      ...result,
      content: [{ type: 'text', text: JSON.stringify(next) }, ...blocks],
      structuredContent: next,
    }
  }

  async function runTask(task: UnifiedTask, args: Args): Promise<CallToolResult> {
    const ref = args.model ?? defaults.get(task)
    if (!ref) invalid('需要 model：先用 find_models 选一个，不会自动挑选计费模型')
    const entry = required(ref)
    const tool =
      entry.tools.get(task) ??
      invalid(
        `${entry.title} 不支持 ${TASKS[task].tool}，可用于 ${[...entry.tools.keys()].map((item) => TASKS[item].tool).join('、')}`,
      )
    const { model: _model, options: rawOptions, wait, out_dir, ...given } = args
    const extra = (rawOptions ?? {}) as Args
    const { schemas: allowed, validator } = taskOptions(entry, task)
    const unknown = Object.keys(extra).filter((name) => !(name in allowed))
    if (unknown.length)
      invalid(
        `${entry.title} 没有专属参数 ${unknown.join('、')}，可用：${Object.keys(allowed).join('、') || '无'}`,
      )
    const missing = (tool.unified?.required ?? []).filter((name) => extra[name] === undefined)
    if (missing.length)
      invalid(
        `${entry.title} 需要 options.${missing.map((name) => `${name}（${JSON.stringify(allowed[name])}）`).join('、')}`,
      )
    const wrong = problems(validator, extra)
    if (wrong) invalid(`options 不符合要求：${wrong}`)

    const native: Args = {}
    for (const [name, value] of Object.entries(checkLimits(entry, task, given))) {
      const target = targetOf(tool, name) ?? invalid(`${entry.title} 在当前平台不支持参数 ${name}`)
      native[target] = value
    }
    const modelParam = tool.unified?.modelParam === undefined ? 'model' : tool.unified.modelParam
    if (modelParam && entry.model) native[modelParam] = entry.ref
    const result = await entry.platform.handlers.callTool(tool.name, {
      ...native,
      ...extra,
      // 原生操作直接返回结果或任务 ID，没有等待这一步
      ...(wait === undefined || (tool.route.kind === 'native' && !targetOf(tool, 'wait'))
        ? {}
        : { wait }),
      ...(out_dir === undefined ? {} : { out_dir }),
    })
    return withJobRef(result, entry.channel)
  }

  async function platformVoices(platform: UnifiedPlatform, args: Args): Promise<Args> {
    const tools = platform.set.all.filter((tool) => tool.voices)
    const call = async (tool: GeneratedTool, params: Args): Promise<Args> => {
      const result = await platform.handlers.callTool(tool.name, params)
      if (result.isError) invalid(result.content[0].text)
      return (result.structuredContent ?? {}) as Args
    }
    const id = args.voice
    const lookup = tools.find((tool) => tool.voices!.idParam)
    if (id !== undefined && lookup)
      return { voice: await call(lookup, { [lookup.voices!.idParam!]: id }) }

    const list =
      tools.find((tool) => tool.voices!.lists) ?? invalid('不能列出全部音色，请传 voice 按 ID 查询')
    const { lists, page, note } = list.voices!
    const found: Args[] = []
    const pages = page ? VOICE_PAGES : 1
    let more = false
    for (let index = 0; index < pages; index++) {
      const result = await call(list, page ? { [page.index]: index, [page.size]: page.max } : {})
      const items = lists!.flatMap((key) =>
        ((result[key] ?? []) as Args[]).map((item) =>
          lists!.length > 1 ? { ...item, source: key } : item,
        ),
      )
      found.push(...items)
      more = page !== undefined && items.length >= page.max
      if (!more) break
    }
    if (id !== undefined) {
      const voice = found.find((item) => item.voice_id === id)
      return voice ? { voice } : invalid(`没有找到音色 ${String(id)}${note ? `；${note}` : ''}`)
    }
    const limit = Number(args.limit ?? VOICE_LIMIT)
    return {
      total: more ? `至少 ${found.length}` : found.length,
      voices: found.slice(0, limit),
      ...(note ? { note } : {}),
    }
  }

  /** 某个平台查询失败时照常返回其他平台的结果；一个都没查到才报错。 */
  async function listVoices(args: Args): Promise<CallToolResult> {
    const targets = voicePlatforms.filter(
      (platform) => !args.platform || platform.key === args.platform,
    )
    const settled = await Promise.allSettled(
      targets.map((platform) => platformVoices(platform, args)),
    )
    const failures = settled.flatMap((item) => (item.status === 'rejected' ? [item.reason] : []))
    if (failures.length === 1 && targets.length === 1) throw failures[0]
    const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
    if (failures.length === targets.length)
      invalid(
        failures.map((error, index) => `${targets[index]!.key}：${messageOf(error)}`).join('；'),
      )
    return reply({
      platforms: settled.map((item, index) => ({
        platform: targets[index]!.key,
        ...(item.status === 'fulfilled' ? item.value : { error: messageOf(item.reason) }),
      })),
    })
  }

  async function getJob(args: Args): Promise<CallToolResult> {
    const id = typeof args.job_id === 'string' ? args.job_id.trim() : ''
    if (!id) {
      const lists = await Promise.all(
        active
          .filter((platform) => platform.set.byName.has('list_jobs'))
          .map((platform) => platform.handlers.callTool('list_jobs', {})),
      )
      const jobs = lists
        .flatMap((item) => (item.structuredContent as { jobs: Args[] }).jobs)
        .map(({ id: remote, channel, ...rest }) => ({
          job_id: channel ? `${String(channel)}:${String(remote)}` : remote,
          ...rest,
        }))
      return reply({ jobs, note: '只列出本次连接提交的任务；更早的任务用当时返回的 job_id 查询。' })
    }
    const channel = id.slice(0, Math.max(id.indexOf(':'), 0))
    const platform =
      active.find((item) => item.channels.includes(channel)) ??
      invalid('job_id 须带渠道前缀，如提交时返回的 渠道:任务ID')
    if (!platform.set.byName.has('get_job')) invalid(`${platform.title} 没有可查询的异步任务`)
    return withJobRef(await platform.handlers.callTool('get_job', args), channel)
  }

  const validators = new Map<string, z.ZodType>()

  function argumentValidator({ name, inputSchema }: MCPTool): z.ZodType {
    let validator = validators.get(name)
    if (!validator) {
      // 缺 model 时由 runTask 给出更具体的提示
      const required = (inputSchema.required ?? []).filter((item) => item !== 'model')
      validator = z.fromJSONSchema({ ...inputSchema, required } as Schema)
      validators.set(name, validator)
    }
    return validator
  }

  async function callTool(name: string, raw: Args): Promise<CallToolResult> {
    const extraTool = extras.enabled.get(name)
    if (extraTool) {
      const { platform, tool } = extraTool
      // 统一入口给出的任务 ID 带渠道，平台工具只认原 ID
      const args = Object.fromEntries(
        Object.entries(raw).map(([key, value]) => {
          const prefix =
            key.endsWith('task_id') &&
            typeof value === 'string' &&
            platform.channels.find((channel) => value.startsWith(`${channel}:`))
          return [key, prefix ? value.slice(prefix.length + 1) : value]
        }),
      )
      return withJobRef(await platform.handlers.callTool(tool.name, args), platform.channels[0]!)
    }
    const tool = tools.find((item) => item.name === name)
    if (!tool) return invalid(`未知工具 ${name}`)
    const args = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== null))
    const known = Object.keys(tool.inputSchema.properties ?? {})
    const unknown = Object.keys(args).filter((key) => !known.includes(key))
    if (unknown.length)
      invalid(
        `${name} 没有参数 ${unknown.join('、')}，可用：${known.join('、')}${known.includes('options') ? '；模型专属参数放进 options' : ''}`,
      )
    const wrong = problems(argumentValidator(tool), args)
    if (wrong) invalid(`${name} 参数不符合要求：${wrong}`)
    if (name === FIND_MODELS.name) return findModels(args)
    if (name === DESCRIBE_MODEL.name) return describeModel(args)
    if (name === GET_JOB.name) return getJob(args)
    if (name === voiceTool.name) return listVoices(args)
    return runTask(taskByTool.get(name)!, args)
  }

  const skills = createSkillCatalog('all', tools, options.skills)
  return {
    serverInfo: options.serverInfo,
    instructions:
      '多平台 AI 生成服务。没有确定模型时先用 find_models 按任务和条件查找；要用专属参数或选音色时用 describe_model。不会自动更换模型。',
    skills,
    listTools: () => tools,
    callTool,
  }
}
