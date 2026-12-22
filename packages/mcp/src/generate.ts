/** 从 ModelDeclaration + 适配器 + 工具目录生成 MCP 工具集合。 */
import type { ModelDeclaration, PlatformAdapter, PlatformDescriptor, ToolSpec } from 'modelbay'
import { findPlatform, isSelectable } from 'modelbay'
import {
  deriveAnnotations,
  deriveDefaultNote,
  deriveInputSchema,
  deriveToolDescription,
} from './derive'
import { deriveMeta, EXTRA_TOOL_NAMES, type ToolMeta } from './tool-meta'
import type { GeneratedTool, GeneratedToolSet, MCPTool, ToolGroup, ToolRoute } from './types'

export interface GenerateOptions {
  /** 平台适配器，提供运行时的 models 与 nodeOnly。缺省时读取平台的静态目录。 */
  adapter?: PlatformAdapter
  /** 直接给声明（测试构造伪造声明时用）。优先于 adapter.models。 */
  models?: readonly ModelDeclaration[]
  /** 在哪个渠道里派生默认模型；缺省取平台主渠道（只配了套餐 key 时传套餐渠道）。 */
  channel?: string
  /** Channels available in this connection, in priority order. */
  channels?: readonly string[]
  /** 只启用指定的业务工具。保留本地帮助与声明查询，仍受工具组和渠道限制。 */
  tools?: readonly string[]
}

/** 去掉内部字段，得到 MCP tools/list 的公开工具形状。 */
export function toMCPTool(tool: GeneratedTool): MCPTool {
  const { name, description, inputSchema, outputSchema, annotations } = tool
  return {
    name,
    description,
    inputSchema,
    ...(outputSchema ? { outputSchema } : {}),
    annotations,
  }
}

/** 保留所有可调用字段、约束和默认值。逐模型说明和 ID 列表由本地帮助按需提供。 */
export function compactTool(tool: GeneratedTool): MCPTool {
  const full = toMCPTool(tool)
  const { title: _title, ...inputSchema } = full.inputSchema
  const properties = inputSchema.properties
  if (properties?.model?.description) {
    inputSchema.properties = {
      ...properties,
      model: { ...properties.model, description: '渠道:模型 ID，见 list_declared_models' },
    }
  }
  return { ...full, description: tool.summary ?? full.description, inputSchema }
}

/** 按启用的工具组过滤（MCP_TOOL_GROUPS 开关）。 */
export function toolsInGroups(
  set: GeneratedToolSet,
  groups: readonly ToolGroup[],
): GeneratedTool[] {
  return set.all.filter((tool) => groups.includes(tool.group))
}

export function listTools(set: GeneratedToolSet, groups: readonly ToolGroup[]): MCPTool[] {
  return toolsInGroups(set, groups).map(toMCPTool)
}

/** 生成全量工具（含所有组）；实际 tools/list 由 listTools 按组过滤。 */
export function generateTools(
  target: PlatformDescriptor | string,
  options: GenerateOptions = {},
): GeneratedToolSet {
  const platform = typeof target === 'string' ? findPlatform(target) : target
  if (!platform?.mcp) throw new Error(`平台「${String(target)}」没有 MCP 工具目录`)
  const declared = options.models ?? options.adapter?.models ?? platform.models ?? []
  // 已归档（retired）的模型不进工具 schema 和说明；list_declared_models 仍能查到记录
  const channel = options.channel ?? platform.primaryChannel
  const available = options.channels?.length ? options.channels : [channel]
  const models = declared.filter(isSelectable).flatMap((model) => {
    if (!options.channels?.length) return [model]
    const channels = model.channels.filter((ref) => available.includes(ref.channel))
    return channels.length ? [{ ...model, channels }] : []
  })
  const nodeOnly = new Set(options.adapter?.nodeOnly ?? [])
  const capabilities = models.flatMap((model) => model.capabilities)
  // 兜底能力仅用于派生无明确能力映射的工具；不是模型参数/上下限/默认值/生命周期。
  const defaultCapability = capabilities[0] ?? 'text.chat'
  // 深拷贝，生成过程不改动平台包里的工具定义
  const entries = platform.mcp.tools.map(({ mapArguments, ...rest }) => ({
    ...structuredClone(rest),
    ...(mapArguments ? { mapArguments } : {}),
  }))

  const all: GeneratedTool[] = []
  const selected = options.tools?.length ? new Set(options.tools) : undefined
  for (const entry of entries) {
    if (selected && entry.name !== 'get_tool_help' && !selected.has(entry.name)) continue
    if (entry.channels && !available.some((id) => entry.channels!.includes(id))) continue
    // 专用模型可以只在次选渠道提供。工具默认值和原生调用都绑定到有凭证的渠道。
    let toolChannel = channel
    if (entry.native) {
      const supports = (model: ModelDeclaration) => model.native?.some((op) => op === entry.native)
      if (declared.some(supports)) {
        const eligible = available.find((id) =>
          models.some(
            (model) => supports(model) && model.channels.some((ref) => ref.channel === id),
          ),
        )
        if (!eligible) continue
        toolChannel = eligible
      }
    }
    const tool = buildTool(entry, toolChannel, models, defaultCapability, nodeOnly)
    // 能力下的声明全部归档：工具不再提供
    if (tool.route.kind === 'submit' && archivedOnly(declared, models, tool.route.capability)) {
      continue
    }
    all.push(tool)
  }
  for (const name of EXTRA_TOOL_NAMES) {
    all.push(buildExtraTool(name))
  }

  const routes = new Map<string, ToolRoute>()
  const byName = new Map<string, GeneratedTool>()
  for (const tool of all) {
    routes.set(tool.name, tool.route)
    byName.set(tool.name, tool)
  }
  return { platform: platform.key, declaredModels: declared, all, routes, byName }
}

function archivedOnly(
  declared: readonly ModelDeclaration[],
  selectable: readonly ModelDeclaration[],
  capability: string,
): boolean {
  const has = (list: readonly ModelDeclaration[]) =>
    list.some((model) => model.capabilities.includes(capability as never))
  return has(declared) && !has(selectable)
}

function buildTool(
  entry: ToolSpec,
  channel: string,
  models: readonly ModelDeclaration[],
  defaultCapability: string,
  nodeOnly: Set<string>,
): GeneratedTool {
  // 平台在工具定义里写明的字段优先；没写的按通用工具名约定推断。
  const convention = deriveMeta(entry.name)
  const meta = {
    ...convention,
    nature: entry.nature ?? convention.nature,
    group: entry.group ?? convention.group,
  }
  const capability = entry.capability ?? meta.capability ?? defaultCapability
  const route = buildRoute(meta, entry.native, capability)

  // nodeOnly 是适配器声明的可选 node: 子路径能力，强制归入可选组。
  const group: ToolGroup = route.kind === 'native' && nodeOnly.has(route.op) ? 'node' : meta.group

  const nativeOp = route.kind === 'native' ? route.op : undefined
  // 查询帮助、任务和余额等操作没有模型，不能把平台的第一个模型能力套在它们身上。
  const hasModels =
    route.kind === 'submit' ||
    (route.kind === 'native' &&
      (Boolean(entry.capability ?? meta.capability) ||
        models.some((model) => model.native?.some((op) => op === route.op))))
  const inputSchema = hasModels
    ? deriveInputSchema(entry, models, capability, channel, nativeOp)
    : structuredClone(entry.inputSchema)
  if (route.kind === 'local' && route.handler === 'tool-help') {
    inputSchema.properties = {
      ...inputSchema.properties,
      include_schema: { type: 'boolean', description: '附完整参数表及可选模型 ID' },
    }
  }
  const annotations = deriveAnnotations(meta.nature)
  // 工具说明里的模型清单与各模型上限由声明派生，改声明这段文字就跟着变。
  const note = hasModels ? deriveDefaultNote(entry, models, capability, channel, nativeOp) : ''
  const description = hasModels
    ? deriveToolDescription(entry.description, models, capability, nativeOp)
    : entry.description

  const tool: GeneratedTool = {
    name: entry.name,
    description: description + (note ? `\n${note}\n` : ''),
    summary: (entry.summary ?? entry.description).trim() + (note ? ' model 必须显式指定。' : ''),
    inputSchema,
    ...(entry.outputSchema ? { outputSchema: structuredClone(entry.outputSchema) } : {}),
    annotations,
    group,
    route,
    ...(entry.mapArguments ? { mapArguments: entry.mapArguments } : {}),
    ...(entry.capabilityBy ? { capabilityBy: entry.capabilityBy } : {}),
    ...(entry.unified ? { unified: entry.unified } : {}),
    ...(entry.voices ? { voices: entry.voices } : {}),
    ...(entry.platformOnly ? { platformOnly: true } : {}),
    ...(hasModels ? { modelOptions: modelOptionNames(entry, models) } : {}),
  }

  return tool
}

/** 模型在 optionsSchema 里声明的专属参数名。 */
export function modelOptions(model: ModelDeclaration): string[] {
  return Object.keys((model.optionsSchema?.properties as object | undefined) ?? {})
}

/** 平台工具定义里没有、只来自模型 optionsSchema 的参数名。 */
function modelOptionNames(entry: ToolSpec, models: readonly ModelDeclaration[]): string[] {
  const own = entry.inputSchema.properties ?? {}
  const names = models.flatMap(modelOptions)
  return [...new Set(names)].filter((name) => !(name in own))
}

function buildRoute(meta: ToolMeta, nativeOp: string | undefined, capability: string): ToolRoute {
  // 工具定义写明的 native 优先于按工具名推断的本地处理器
  if (nativeOp) {
    return { kind: 'native', op: nativeOp, nature: meta.nature }
  }
  if (meta.localHandler) {
    return { kind: 'local', handler: meta.localHandler, nature: meta.nature }
  }
  return { kind: 'submit', capability, nature: meta.nature }
}

/** 超出基线的新工具：让客户端从声明派生可用模型与生命周期，不硬编码模型清单。 */
function buildExtraTool(name: string): GeneratedTool {
  return {
    name,
    summary: '查模型 ID、渠道、状态和上下文限制。本地查询，建议先筛选。',
    description:
      '列出本平台声明的模型 ID、能力、生命周期提示与各渠道的上下文窗口 / 最大输出（从 ModelDeclaration 派生），不联网、不计费。',
    inputSchema: {
      type: 'object',
      title: 'listDeclaredModelsArguments',
      properties: {
        capability: { type: 'string', description: '按归一化能力筛选（可选）' },
        keyword: { type: 'string', description: '按名称、模型 ID 或别名过滤' },
        channel: { type: 'string', description: '仅返回指定渠道' },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        models: { type: 'array', items: { type: 'object', additionalProperties: true } },
      },
    },
    annotations: deriveAnnotations('local'),
    group: 'core',
    route: { kind: 'local', handler: 'models', nature: 'local' },
  }
}

/** 测试/文档用：返回某组启用时的工具名集合。 */
export function toolNames(set: GeneratedToolSet, groups: readonly ToolGroup[]): string[] {
  return listTools(set, groups).map((tool) => tool.name)
}
