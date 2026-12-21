/** 平台声明共用的 MCP 字段。每次创建独立对象，供各渠道派生模型约束。 */
import type { ToolSchema, ToolSpec } from '@modelbay/core'
import type { Json } from './http'

type Field = 'string' | 'number' | 'integer' | 'boolean' | 'object'

function field(type: Field) {
  return type === 'object' ? { type, additionalProperties: true } : { type }
}

export function nullable(schema: Field | Json) {
  return {
    anyOf: [typeof schema === 'string' ? field(schema) : schema, { type: 'null' }],
    default: null,
  }
}

export function nullableArray(items: 'string' | 'object') {
  return nullable({ type: 'array', items: field(items) })
}

export function toolHelp(): ToolSpec {
  return {
    name: 'get_tool_help',
    description: '按工具名读取完整用法、模型限制与示例，不联网、不计费。',
    inputSchema: {
      type: 'object',
      title: 'get_tool_helpArguments',
      properties: { tool: { type: 'string' } },
      required: ['tool'],
    },
  }
}

export function videoSchema(
  fields: Record<string, Json>,
  output: 'out_dir' | 'output_directory' = 'out_dir',
): ToolSchema {
  return {
    type: 'object',
    title: 'generate_videoArguments',
    properties: {
      prompt: { type: 'string', default: '' },
      model: { type: 'string' },
      first_frame: nullable('string'),
      last_frame: nullable('string'),
      reference_images: nullableArray('string'),
      reference_videos: nullableArray('string'),
      reference_audios: nullableArray('string'),
      ...fields,
      wait: jobWait(),
      [output]: nullable('string'),
      parameters: nullable('object'),
    },
  }
}

/** 方舟与百炼的音画视频共享模型参数，平台字段由各自的工具定义补充。 */
export function audioVideoFields(
  extra: Record<string, Json>,
): Pick<ToolSpec, 'modelParams' | 'inputSchema'> {
  return {
    modelParams: {
      resolution: 'resolution',
      ratio: 'aspectRatio',
      duration: 'duration',
      seed: 'seed',
    },
    inputSchema: videoSchema({
      resolution: { type: 'string' },
      ratio: { type: 'string' },
      duration: nullable('integer'),
      audio: { type: 'boolean', default: true },
      ...extra,
    }),
  }
}

function jobWait() {
  return { type: 'integer', default: 0, minimum: 0, maximum: 90 }
}

export function getJobSchema(extra: Record<string, Json> = {}): ToolSchema {
  return {
    type: 'object',
    title: 'get_jobArguments',
    properties: {
      job_id: nullable('string'),
      task_id: nullable('string'),
      wait: jobWait(),
      ...extra,
    },
  }
}

export function recoverJobSchema(extra: Record<string, Json> = {}): ToolSchema {
  return {
    type: 'object',
    title: 'recover_jobArguments',
    properties: { job_id: { type: 'string' }, wait: jobWait(), ...extra },
    required: ['job_id'],
  }
}

export function listJobsSchema(): ToolSchema {
  return {
    type: 'object',
    title: 'list_jobsArguments',
    properties: {
      limit: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
      kind: nullable('string'),
    },
  }
}

const MCP_FIELDS = ['model', 'wait', 'out_dir', 'output_directory']
export const CHAT_FIELDS = [
  'prompt',
  'system',
  'history',
  'images',
  'max_tokens',
  'temperature',
] as const

/** 路由字段与通用输入留在顶层。平台选项按 parameters、扁平参数、平台换算结果的顺序覆盖。 */
export function mapToolExtras(
  args: Json,
  keep: readonly string[],
  options: { rename?: Record<string, string>; overrides?: Json } = {},
): Json {
  const { parameters, ...rest } = args
  const kept: Json = {}
  const extra: Json = {
    ...(typeof parameters === 'object' && parameters !== null ? parameters : {}),
  }
  for (const [key, value] of Object.entries(rest)) {
    if (keep.includes(key) || MCP_FIELDS.includes(key)) kept[key] = value
    else extra[options.rename?.[key] ?? key] = value
  }
  Object.assign(extra, options.overrides)
  return Object.keys(extra).length ? { ...kept, extra } : kept
}
