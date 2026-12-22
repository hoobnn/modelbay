/** MCP 生成器与 stdio server 的公共类型。 */
import type {
  ModelDeclaration,
  ToolGroup as CoreToolGroup,
  ToolNature as CoreToolNature,
  ToolSpec,
} from 'modelbay'
import type { SkillCatalog } from './skills'

/** 打开哪些工具组的环境变量（逗号分隔）。 */
export const GROUP_ENV_VAR = 'MODELBAY_MCP_GROUPS'

/** 启动时仅列调用所需的说明，设为 full 可直接展开逐模型文档。 */
export const TOOL_DETAIL_ENV_VAR = 'MODELBAY_MCP_TOOL_DETAIL'

/** 按名称缩小工具范围，仍遵守工具组与渠道限制。 */
export const TOOLS_ENV_VAR = 'MODELBAY_MCP_TOOLS'

/** 按名称选择当前连接发布的 Skill，`none` 表示不发布。同时连多个平台时用来避免重复。 */
export const SKILLS_ENV_VAR = 'MODELBAY_MCP_SKILLS'

/** 调用没给 `out_dir` 时的默认输出目录；结果落到 `<目录>/<平台>`。不设就不落盘。 */
export const OUT_DIR_ENV_VAR = 'MODELBAY_MCP_OUT_DIR'

/** 统一入口各任务的默认模型，如 `image=ark:<ID>,video=bailian:<ID>`；不设就要求调用方选模型。 */
export const DEFAULT_MODELS_ENV_VAR = 'MODELBAY_MCP_DEFAULT_MODELS'

/** 统一入口提供哪些平台专属工具：`平台.工具`、`平台` 或 `none`，逗号分隔；不设就全部提供。 */
export const PLATFORM_TOOLS_ENV_VAR = 'MODELBAY_MCP_PLATFORM_TOOLS'

/** 工具组开关。默认只暴露 core；其余三组默认不启用。 */
export const TOOL_GROUPS = [
  'core',
  'realtime',
  'management',
  'node',
] as const satisfies readonly CoreToolGroup[]
export type ToolGroup = (typeof TOOL_GROUPS)[number]

export const MCP_TOOL_GROUPS: {
  readonly all: readonly ToolGroup[]
  readonly default: readonly ToolGroup[]
  readonly optional: readonly ToolGroup[]
} = {
  all: TOOL_GROUPS,
  default: ['core'],
  optional: ['realtime', 'management', 'node'],
}

/**
 * 工具的操作性质，是「能力元数据」的一部分：annotations 与路由都从它派生，
 * 不直接照抄基线（基线条目有缺 destructiveHint 的情况）。
 */
export const TOOL_NATURES = [
  'generate',
  'query',
  'mutate',
  'local',
  'realtime',
] as const satisfies readonly CoreToolNature[]
export type ToolNature = (typeof TOOL_NATURES)[number]

export interface JsonSchema {
  type?: string
  title?: string
  description?: string
  properties?: Record<string, Record<string, unknown>>
  required?: string[]
  [key: string]: unknown
}

export interface ToolAnnotations {
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

/** MCP tools/list 返回的工具（公开形状，不含内部字段）。 */
export interface MCPTool {
  name: string
  description: string
  inputSchema: JsonSchema
  outputSchema?: JsonSchema
  annotations: ToolAnnotations
}

/** 工具定义由各平台包的 `src/mcp/tools.ts` 提供，类型在 core。 */
export type { ToolSpec }

/** tools/call 的路由描述。 */
export type ToolRoute =
  | { kind: 'submit'; capability: string; nature: ToolNature }
  | { kind: 'native'; op: string; nature: ToolNature }
  | { kind: 'local'; handler: LocalHandler; nature: ToolNature }

export type LocalHandler = 'tool-help' | 'capabilities' | 'models' | 'jobs' | 'usage-examples'

/** 生成后的工具（含内部字段，供 server 路由与分组过滤用）。 */
export interface GeneratedTool extends MCPTool {
  /** 只用于清单展示，不改变完整帮助或实际调用。 */
  summary?: string
  group: ToolGroup
  route: ToolRoute
  mapArguments?: ToolSpec['mapArguments']
  capabilityBy?: ToolSpec['capabilityBy']
  /** 承接统一入口的哪种任务。 */
  unified?: ToolSpec['unified']
  voices?: ToolSpec['voices']
  platformOnly?: boolean
  /** 由各模型 optionsSchema 并入的参数名：只有部分模型支持，调用时按所选模型核对。 */
  modelOptions?: readonly string[]
}

export interface GeneratedToolSet {
  /** 平台键（`PlatformDescriptor.key`）。 */
  platform: string
  /** 本次工具 schema 使用的完整声明目录，包括历史模型。 */
  declaredModels?: readonly ModelDeclaration[]
  /** 全量工具（含所有组）。 */
  all: GeneratedTool[]
  routes: Map<string, ToolRoute>
  byName: Map<string, GeneratedTool>
}

/** tools/call 的内容块：文本，或 MCP 标准的 base64 图片 / 音频 / 内嵌资源。 */
interface TextContent {
  type: 'text'
  text: string
}

export type CallToolContent =
  | TextContent
  | { type: 'image' | 'audio'; data: string; mimeType: string }
  | { type: 'resource'; resource: { uri: string; mimeType: string; blob: string } }

export interface CallToolResult {
  /** 第一个块总是文本说明；字节结果跟在后面 */
  content: [TextContent, ...CallToolContent[]]
  isError?: boolean
  structuredContent?: unknown
}

/** JSON-RPC 2.0 消息。 */
export interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: number | string | null
  method: string
  params?: Record<string, unknown>
}

export interface JsonRpcError {
  code: number
  message: string
  data?: unknown
}

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: number | string | null
  result?: unknown
  error?: JsonRpcError
}

export interface ServerInfo {
  name: string
  version: string
}

/** createServer 的处理器由调用方注入，server 本身不依赖 core / 适配器。 */
export interface ServerHandlers {
  serverInfo: ServerInfo
  protocolVersion?: string
  instructions?: string
  skills?: SkillCatalog
  listTools(): MCPTool[] | Promise<MCPTool[]>
  callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>
}
