/**
 * 平台自描述：每个平台包导出一个 `PlatformDescriptor`，汇总入口、MCP、CLI
 * 都只遍历注册表里的描述对象，不再各自维护平台清单、密钥名或工具目录。
 *
 * 新增平台时只需要写一个平台包，再把它的描述对象加进 `modelbay` 的注册表。
 */
import type { PlatformAdapter } from './adapter'
import type { ModelDeclaration } from './declarations'
import type { ModelParamKind } from './model-limits'

/** 平台需要的密钥与配置项，只记名字，SDK 不存储值。 */
export interface PlatformSecrets {
  /**
   * 必填密钥，外层是「任选其一」的几组，内层同一组的名字要全部配置。
   * 例如豆包语音：`[['DOUBAO_API_KEY'], ['DOUBAO_APP_ID', 'DOUBAO_ACCESS_TOKEN']]`。
   */
  required: readonly (readonly string[])[]
  /** 可选配置：缺了照样能用，只是个别能力不可用（例如方舟的参考视频存储）。 */
  optional?: readonly string[]
  /** 规范名 → 也接受的别名（上游文档里的官方名、旧名）。 */
  aliases?: Readonly<Record<string, readonly string[]>>
}

/** JSON Schema 片段（MCP 工具的输入输出）。 */
export interface ToolSchema {
  type?: string
  title?: string
  description?: string
  properties?: Record<string, Record<string, unknown>>
  required?: string[]
  [key: string]: unknown
}

/** MCP 工具的操作性质：决定 annotations（只读 / 破坏性 / 幂等 / 联网）。缺省 `generate`。 */
export type ToolNature = 'generate' | 'query' | 'mutate' | 'local' | 'realtime'

/** MCP 工具组：默认只暴露 `core`，其余组由 `MODELBAY_MCP_GROUPS` 打开。缺省 `core`。 */
export type ToolGroup = 'core' | 'realtime' | 'management' | 'node'

/** 统一 MCP 入口按任务提供的工具。每种任务在一个平台可由一个或多个工具承接。 */
export type UnifiedTask =
  | 'chat'
  | 'image'
  | 'video'
  | 'video_edit'
  | 'avatar'
  | 'speech'
  | 'audio'
  | 'transcribe'
  | 'voice_clone'
  | 'voice_design'
  | 'embed'
  | 'rerank'

/** 平台工具怎样承接统一入口的任务。字段名的差异写在平台包里，入口不含平台分支。 */
export interface UnifiedBinding {
  task: UnifiedTask
  /** 通用参数名 → 本工具的参数名。同名的不用写；两边都没有的参数视为不支持。 */
  params?: Readonly<Record<string, string>>
  /** 模型 ID 放进哪个参数，缺省 `model`；`null` 表示该操作不选模型。 */
  modelParam?: string | null
  /** 通用参数在这个平台的特殊含义，随模型详情返回。 */
  notes?: Readonly<Record<string, string>>
  /** 必须由调用方明确给出的专属参数。 */
  required?: readonly string[]
}

/**
 * 一条 MCP 工具定义：只写与模型无关的平台特有部分（字段形状、平台开关、参数说明）。
 * 可选模型、默认值、上下限、生命周期提示由 `@modelbay/mcp` 在运行时从声明派生。
 */
/** 平台工具怎样承接统一入口的音色查询。按 ID 查和列出全部可以是两个工具。 */
export interface VoiceLookup {
  /** 按 ID 查一个音色时用的参数名；不写表示这个工具列出全部。 */
  idParam?: string
  /** 列表结果里哪些字段放着账号自己的音色。 */
  lists?: readonly string[]
  /** 按页码翻页的参数；不写表示一次返回全部。 */
  page?: { index: string; size: string; max: number }
  /** 随结果返回的说明。 */
  note?: string
}

export interface ToolSpec {
  name: string
  /** 精简工具清单中的用途与关键限制。完整用法放在 description 中，按需读取。 */
  summary?: string
  description: string
  inputSchema: ToolSchema
  outputSchema?: ToolSchema
  /** 哪些参数随模型变化，以及它们对应声明里的哪一项上限。 */
  modelParams?: Record<string, ModelParamKind>
  /** 该工具对应的归一化能力；用于挑选声明和路由。缺省按工具名的通用约定推断。 */
  capability?: string
  /** 平台独有能力：调用 `adapter.native(op, params)`，而不是按能力 submit。 */
  native?: string
  /** Restrict tools without a channel-specific model declaration to these channels. */
  channels?: readonly string[]
  /** 操作性质；缺省按通用工具名约定，再缺省为 `generate`。 */
  nature?: ToolNature
  /** 统一入口的通用任务已覆盖，只在单独启动本平台时提供。 */
  platformOnly?: boolean
  /** 工具组；缺省按通用工具名约定，再缺省为 `core`。 */
  group?: ToolGroup
  /**
   * MCP 参数 → 适配器输入（submit）或 native 参数的平台专属换算。
   * 收到的参数已去掉 null；`model` 是解析后的渠道内模型 ID（native 路由时为空串）。
   * 通用换算（messages、素材、`wait`、`out_dir` 等）在之后由 `@modelbay/mcp` 处理。
   */
  mapArguments?(args: Record<string, unknown>, context: { model: string }): Record<string, unknown>
  /**
   * 一个工具按参数对应多种能力时（如音乐 / 音效），参数名与「取值 → 能力」的映射。
   * 该参数只用于路由，不传给适配器；没传或取值不在表里时用 `capability`。
   */
  capabilityBy?: { param: string; values: Readonly<Record<string, string>> }
  /** 承接统一入口的哪种任务；不写表示平台专属工具，统一入口默认不提供。 */
  unified?: UnifiedBinding
  /** 承接统一入口的 `list_voices`。 */
  voices?: VoiceLookup
}

/** 一个平台的完整自描述。 */
export interface PlatformDescriptor<Options extends object = object> {
  /** 平台键，也是包名后缀、MCP 命令参数：`ark`、`bailian`… */
  key: string
  title: string
  /** 静态目录，用于在创建适配器前读取模型声明。内置平台均提供。 */
  models?: readonly ModelDeclaration[]
  /** 未指定模型时，默认模型在哪个渠道里选。 */
  primaryChannel: string
  secrets: PlatformSecrets
  /**
   * 多渠道平台里每个渠道要的密钥（任一即可），如方舟 `{ ark: ['ARK_API_KEY'], 'ark-plan': [...] }`。
   * MCP 据此在只配了某个渠道的 key 时把调用路由到那个渠道；不声明表示所有渠道共用 `secrets`。
   */
  channelSecrets?: Record<string, readonly string[]>
  /**
   * 创建本平台的全部适配器（一个平台可以有多个渠道 / 适配器）。
   * `options` 是 `modelbay/<平台>/node` 导出的 `nodeOptions`，注入 Node 专属能力；
   * 不传时得到运行时无关的适配器。
   */
  createAdapters(options?: Options): PlatformAdapter[]
  /** MCP 工具目录；没有的平台不生成 MCP 服务。 */
  mcp?: { tools: readonly ToolSpec[] }
}

/** 定义平台描述对象（只做类型约束）。 */
export function definePlatform<Options extends object>(
  descriptor: PlatformDescriptor<Options>,
): PlatformDescriptor<Options> {
  return descriptor
}

function namesOf(spec: PlatformSecrets, name: string): readonly string[] {
  return [name, ...(spec.aliases?.[name] ?? [])]
}

/** 平台用到的全部环境变量名（必填、可选及其别名），用于从环境里读取。 */
export function secretEnvNames(spec: PlatformSecrets): string[] {
  const names = [...spec.required.flat(), ...(spec.optional ?? [])]
  return [...new Set(names.flatMap((name) => namesOf(spec, name)))]
}

/** 从环境（或任意键值表）里取出平台用得到的密钥。 */
export function readSecrets(
  spec: PlatformSecrets,
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const secrets: Record<string, string> = {}
  for (const name of secretEnvNames(spec)) {
    const value = env[name]?.trim()
    if (value) secrets[name] = value
  }
  return secrets
}

/**
 * 还缺哪些必填密钥：任意一组配齐就返回空数组；否则返回最接近配齐的那一组
 * （已配置的名字最多，平局取靠前的）里缺的规范名。只报告名字，不读取或返回值。
 */
export function missingSecrets(spec: PlatformSecrets, has: (name: string) => boolean): string[] {
  const present = (name: string) => namesOf(spec, name).some(has)
  let best: string[] | undefined
  let bestPresent = -1
  for (const group of spec.required) {
    const missing = group.filter((name) => !present(name))
    if (missing.length === 0) return []
    const count = group.length - missing.length
    if (count > bestPresent) {
      best = missing
      bestPresent = count
    }
  }
  return best ?? []
}
