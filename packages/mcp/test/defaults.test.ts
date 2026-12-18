/**
 * 默认模型的回归测试：四个 MCP 里每个带 `model` 字段的工具，默认值必须等于预期表。
 *
 * 预期表与工具清单快照（`test/baselines/*.json`）里各工具 `model` 字段的 `default` 一致：
 * - 方舟 chat 的 `pro` → `doubao-seed-2-1-pro-260915`（按量渠道，不是套餐渠道）；
 * - 百炼按量 chat 默认 `qwen4-max`，生图默认 `qwen-image-3.0-pro`，
 *   视频的 `wan` → `wan3.0-video`；
 * - MiniMax 音乐模型全部归档（retired），音乐生成工具不再提供。
 */
import { describe, expect, it } from 'vite-plus/test'
import { canBeDefault, type ModelDeclaration } from '@modelbay/core'
import { generateTools } from '../src/generate'
import type { PlatformAdapter } from '@modelbay/core'
import { arkAdapter } from '@modelbay/ark'
import { bailianAdapter } from '@modelbay/bailian'
import { doubaoAdapter } from '@modelbay/doubao-speech'
import { minimaxAdapter } from '@modelbay/minimax'
import { type McpKey, platformOf } from './fixtures'

const ADAPTERS: Record<McpKey, PlatformAdapter> = {
  ark: arkAdapter,
  minimax: minimaxAdapter,
  bailian: bailianAdapter,
  'doubao-speech': doubaoAdapter,
}

/** 每个平台每个带 model 字段的工具的预期默认值；undefined = 不给默认值。 */
const EXPECTED: Record<McpKey, Record<string, string | null | undefined>> = {
  ark: {
    chat: 'ark:doubao-seed-2-1-pro-260915',
    embed: undefined,
    generate_image: 'ark:doubao-seedream-5-5-261028',
    generate_video: 'ark:doubao-seedance-2-5-260628',
    generate_audio: 'ark:doubao-seed-audio-1-5-261128',
  },
  minimax: {
    chat: 'minimax:MiniMax-M3.1-Flash',
    generate_video: 'minimax:MiniMax-H3',
    list_video_tasks: null,
    text_to_speech: 'minimax:speech-2.8-hd',
    generate_image: 'minimax:MiniMax-H3-Image',
    h3_image_context_ir: 'minimax:MiniMax-H3-Image',
    clone_voice: 'minimax:speech-2.8-hd',
  },
  bailian: {
    animate_portrait: undefined,
    chat: 'bailian:qwen4-max',
    edit_video: undefined,
    embed: 'bailian:text-embedding-v4',
    generate_audio: 'bailian:qwen-audio-3.1-tts-next',
    generate_image: 'bailian:qwen-image-3.0-pro',
    generate_video: 'bailian:wan3.0-video',
    rerank: 'bailian:qwen3.7-text-rerank',
    speech_to_text: 'bailian:qwen-audio-3.1-asr-flash',
    text_to_speech: null,
    transcribe_file: 'bailian:qwen-audio-3.1-asr-flash-filetrans',
  },
  'doubao-speech': {
    generate_audio: 'doubao-speech:seed-audio-1.0',
    text_to_speech: null,
  },
}

function toolDefaults(platform: McpKey): Record<string, unknown> {
  const set = generateTools(platform, { adapter: ADAPTERS[platform] })
  const out: Record<string, unknown> = {}
  for (const tool of set.all) {
    const model = tool.inputSchema?.properties?.model
    if (!model) continue
    out[tool.name] = model.default
  }
  return out
}

describe('MCP 工具的 model 默认值', () => {
  for (const platform of Object.keys(EXPECTED) as McpKey[]) {
    it(`${platform} 的默认值等于预期表`, () => {
      expect(toolDefaults(platform)).toEqual(EXPECTED[platform])
    })
  }

  it('默认值只能落在平台的主渠道里', () => {
    for (const platform of Object.keys(EXPECTED) as McpKey[]) {
      const primary = platformOf(platform).primaryChannel
      for (const [name, value] of Object.entries(toolDefaults(platform))) {
        if (typeof value !== 'string') continue
        expect(`${name}: ${value.split(':')[0]}`).toBe(`${name}: ${primary}`)
      }
    }
  })

  it('默认值不会是非 active 的模型', () => {
    for (const platform of Object.keys(EXPECTED) as McpKey[]) {
      const models = ADAPTERS[platform].models ?? []
      for (const [name, value] of Object.entries(toolDefaults(platform))) {
        if (typeof value !== 'string') continue
        const id = value.split(':')[1] ?? ''
        const declaration = models.find((model: ModelDeclaration) =>
          model.channels.some((channel) => channel.id === id),
        )
        if (!declaration) throw new Error(`${platform}.${name} 的默认模型没有对应声明`)
        expect(canBeDefault(declaration), `${platform}.${name} 的默认模型不是 active`).toBe(true)
      }
    }
  })

  it('没有默认模型的能力，工具说明里说明必须显式传', () => {
    // 把已归档的音乐模型临时改回 closed-to-new-accounts：可选但不能当默认
    const models = minimaxAdapter.models.map((model) =>
      model.capabilities.includes('audio.music')
        ? ({
            ...model,
            lifecycle: { status: 'closed-to-new-accounts', source: model.lifecycle.source },
          } as ModelDeclaration)
        : model,
    )
    const tool = generateTools('minimax', { models }).byName.get('music_generation')
    expect(tool).toBeDefined()
    expect(tool?.description).toContain('model 必须显式指定')
    expect(tool?.description).toContain('music-3.0')
  })

  it('能力下的声明全部归档，工具不再提供', () => {
    const set = generateTools('minimax', { adapter: minimaxAdapter })
    expect(set.byName.has('music_generation')).toBe(false)
  })
})
