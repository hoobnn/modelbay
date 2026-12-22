/**
 * 统一入口的工具定义：按任务划分，只写所有平台通用的参数。
 * 模型专属参数进 `options`，由 describe_model 按需给出；这里不出现模型 ID、上下限和默认值。
 */
import type { UnifiedTask } from 'modelbay'
import type { JsonSchema } from './types'

const text = (description?: string) => ({ type: 'string', ...(description ? { description } : {}) })
const texts = (description?: string) => ({
  type: 'array',
  items: { type: 'string' },
  ...(description ? { description } : {}),
})
const integer = (description?: string) => ({
  type: 'integer',
  ...(description ? { description } : {}),
})

export interface TaskDefinition {
  tool: string
  /** 平台工具没有写明能力时，用它挑选参与这项任务的模型。 */
  capabilities: readonly string[]
  description: string
  properties: Record<string, Record<string, unknown>>
  required: readonly string[]
  /** 结果是文件或异步任务：提供 wait / out_dir。 */
  files?: true
}

const media = '本地路径或 URL'

export const TASKS: Record<UnifiedTask, TaskDefinition> = {
  chat: {
    tool: 'chat',
    capabilities: ['text.chat'],
    description: '让指定的大模型回答或看图，可用于第二意见。按 token 计费。',
    properties: { prompt: text(), system: text(), images: texts(media), max_tokens: integer() },
    required: ['prompt'],
  },
  image: {
    tool: 'generate_image',
    capabilities: ['image.generate'],
    description: '文生图，或按参考图生成、编辑图片。按张计费。',
    properties: {
      prompt: text(),
      images: texts('参考图，' + media),
      aspect_ratio: text('如 16:9'),
      resolution: text('分辨率档位，如 1K、2K、4K'),
      count: integer('一次生成的张数'),
    },
    required: ['prompt'],
    files: true,
  },
  video: {
    tool: 'generate_video',
    capabilities: ['video.generate'],
    description:
      '文生视频，或用首帧、首尾帧、多种参考素材生成视频。按时长计费，提交后用 get_job 查询，勿重复提交。',
    properties: {
      prompt: text(),
      first_frame: text('首帧图'),
      last_frame: text('尾帧图'),
      reference_images: texts('与首尾帧互斥'),
      reference_videos: texts(),
      reference_audios: texts(),
      duration: integer('秒'),
      aspect_ratio: text('如 16:9'),
      resolution: text('如 720P、1080P、4K'),
      audio: { type: 'boolean', description: '同时生成声音' },
      seed: integer(),
    },
    required: [],
    files: true,
  },
  video_edit: {
    tool: 'edit_video',
    capabilities: [],
    description: '按文字要求修改已有视频。按时长计费，提交后用 get_job 查询。',
    properties: {
      video: text('公网 URL'),
      prompt: text(),
      reference_images: texts(),
      resolution: text(),
    },
    required: ['video', 'prompt'],
    files: true,
  },
  avatar: {
    tool: 'animate_portrait',
    capabilities: [],
    description: '用人像图和音频生成口型同步的数字人视频。提交后用 get_job 查询。',
    properties: { image: text('公网 URL'), audio: text('公网 URL'), resolution: text() },
    required: ['image', 'audio'],
    files: true,
  },
  speech: {
    tool: 'generate_speech',
    capabilities: ['audio.speech'],
    description: '把文字合成语音、配音。按字数计费。',
    properties: {
      text: text(),
      voice: text('音色 ID，见 describe_model 或 list_voices；多数模型可省略'),
      instruction: text('用自然语言描述语气，部分模型支持'),
      speed: { type: 'number', description: '语速倍数' },
    },
    required: ['text'],
    files: true,
  },
  audio: {
    tool: 'generate_audio',
    capabilities: ['audio.music', 'audio.sfx'],
    description: '生成音乐、音效或环境音。时长写进 prompt。',
    properties: { prompt: text(), reference_audios: texts(media) },
    required: [],
    files: true,
  },
  transcribe: {
    tool: 'transcribe_audio',
    capabilities: ['audio.transcribe'],
    description: '把录音转成文字。长录音选支持录音文件的模型。',
    properties: { audio: text(media), language: text() },
    required: ['audio'],
  },
  voice_clone: {
    tool: 'clone_voice',
    capabilities: ['voice.clone'],
    description: '用录音样本复刻音色，返回音色 ID。会计费或消耗次数。',
    properties: {
      audio: text('录音样本，' + media),
      voice: text('音色名或 ID，含义随平台，见 describe_model'),
    },
    required: ['audio'],
  },
  voice_design: {
    tool: 'design_voice',
    capabilities: ['voice.design'],
    description: '按文字描述设计新音色，返回音色 ID。会计费或消耗次数。',
    properties: {
      description: text('声音描述'),
      preview_text: text('试听台词'),
      voice: text('音色名或 ID，含义随平台，见 describe_model'),
    },
    required: ['description', 'preview_text'],
  },
  embed: {
    tool: 'embed',
    capabilities: ['text.embed'],
    description: '把文本转成向量。按 token 计费。',
    properties: { texts: texts() },
    required: ['texts'],
  },
  rerank: {
    tool: 'rerank',
    capabilities: [],
    description: '按与查询的相关性给文本排序。按 token 计费。',
    properties: { query: text(), documents: texts(), top_n: integer() },
    required: ['query', 'documents'],
  },
}

export const TASK_NAMES = Object.keys(TASKS) as UnifiedTask[]

/** 按能力筛选的条件；判断依据全部来自声明。 */
export const FEATURES = [
  'first_frame',
  'first_last_frame',
  'reference_image',
  'reference_video',
  'reference_audio',
  'vision',
  'voice_clone',
] as const
export type Feature = (typeof FEATURES)[number]

export const FIND_MODELS = {
  name: 'find_models',
  description:
    '按任务、厂商和能力查找 AI 模型，返回模型 ID 与关键限制。支持对话、图片、视频、数字人、配音、音乐音效、转写、音色、向量和重排。不带参数时返回总览，包括未启用的平台和专属工具。',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', enum: TASK_NAMES },
      vendor: text('厂商或系列，如 可灵、Vidu、豆包、万相、OpenAI'),
      query: text('型号或专属参数的关键词，如 turbo、hdr、diarization、transparent'),
      features: { type: 'array', items: { type: 'string', enum: [...FEATURES] } },
      min_duration: integer('单次至少支持的秒数'),
      resolution: text('须支持的分辨率档位'),
      limit: integer('默认 10，最多 50'),
    },
    additionalProperties: false,
  } satisfies JsonSchema,
}

export const DESCRIBE_MODEL = {
  name: 'describe_model',
  description: '查看一个模型的完整限制、专属参数（options）和音色。',
  inputSchema: {
    type: 'object',
    properties: {
      model: text('find_models 返回的 ID'),
      all_voices: { type: 'boolean', description: '列出全部预置音色' },
    },
    required: ['model'],
    additionalProperties: false,
  } satisfies JsonSchema,
}

/** 账号里的音色属于平台，不属于某个模型，所以按平台查。 */
export const listVoicesTool = (platforms: readonly string[]) => ({
  name: 'list_voices',
  description:
    '查询账号里复刻和设计的音色，或按 ID 查看一个音色的状态。不计费。预置音色见 describe_model。',
  inputSchema: {
    type: 'object',
    properties: {
      platform: { type: 'string', enum: [...platforms], description: '不传时查询全部平台' },
      voice: text('音色 ID'),
      limit: { ...integer('每个平台最多列出的个数，默认 50'), minimum: 1 },
    },
    additionalProperties: false,
  } satisfies JsonSchema,
})

export const GET_JOB = {
  name: 'get_job',
  description:
    '查询异步任务的进度和结果，文件没存下来时可再次调用补取。不传 job_id 时列出最近的任务。',
  inputSchema: {
    type: 'object',
    properties: {
      job_id: text('提交时返回的 ID'),
      wait: integer('等待结果的秒数，最多 90'),
      out_dir: text('保存目录'),
    },
    additionalProperties: false,
  } satisfies JsonSchema,
}

/** 一种任务的工具 schema。设了默认模型时 `model` 可省略。 */
export function taskSchema(task: UnifiedTask, defaultModel?: string): JsonSchema {
  const { properties, required, files } = TASKS[task]
  return {
    type: 'object',
    properties: {
      model: {
        ...text('find_models 返回的 ID'),
        ...(defaultModel ? { default: defaultModel } : {}),
      },
      ...properties,
      options: {
        type: 'object',
        description: '模型专属参数，见 describe_model',
        additionalProperties: true,
      },
      ...(files
        ? {
            wait: integer('等待结果的秒数，最多 90'),
            out_dir: text('保存目录'),
          }
        : {}),
    },
    required: [...(defaultModel ? [] : ['model']), ...required],
    additionalProperties: false,
  }
}
