/**
 * 音乐生成（HappyShrimp）：异步任务，结果由 poll 读 output.audio_url。上限与可选参数都读声明。
 * 来源：https://docs.bailian.console.aliyun.com/zh/model-studio/happyshrimp-music-generation-api-reference（2026-12-25 核对）
 */
import {
  mediaRequirementProblems,
  ProviderError,
  toBase64,
  toModelInfo,
  type AdapterContext,
  type AdapterRequest,
  type CapabilityInput,
  type MediaRequirement,
  type SubmitResult,
} from '@modelbay/core'
import { pickOptions } from '@modelbay/shared'
import {
  arr,
  asJson,
  pollAfter,
  readAsset,
  requestJson,
  requireWorkspaceHost,
  type Json,
} from './http'
import type { Resolved } from './media'
import { optionsProblem } from './options'
import { resaleTaskId } from './resale'

const MUSIC_PATH = '/api/v1/services/aigc/music-generation/music-synthesis'

interface ReferenceRules {
  title: string
  requirement?: MediaRequirement
}

/** 公网 URL 和 Data URI 原样提交，其余当作素材读出来编码；官方不收 oss:// 临时地址。 */
async function referenceUrl(
  url: string,
  ctx: AdapterContext,
  { title, requirement }: ReferenceRules,
): Promise<string> {
  if (/^(?:https?:\/\/|data:audio\/)/i.test(url)) return url
  if (/^(?:oss:\/\/|data:)/i.test(url))
    throw new ProviderError(
      'invalid_input',
      `${title} 的参考音频须为公网 URL、音频 Data URI 或本地素材`,
    )
  const { data, mime, duration } = await readAsset(ctx, { assetId: url, kind: 'audio' })
  const [problem] = mediaRequirementProblems(
    requirement,
    { mime, size: data.length, duration },
    { title, label: '参考音频', strict: Boolean(ctx.files) },
  )
  if (problem) throw new ProviderError('invalid_input', problem)
  const type = /wav/i.test(mime ?? '') ? 'audio/wav' : 'audio/mpeg'
  return `data:${type};base64,${toBase64(data)}`
}

export async function generateMusic(
  request: AdapterRequest,
  ctx: AdapterContext,
  resolved: Resolved,
): Promise<SubmitResult> {
  const input = request.input as CapabilityInput<'audio.music'>
  const { title, limits, optionsSchema } = toModelInfo(resolved.declaration, resolved.channel)
  const prompt = input.prompt ?? ''
  if (!prompt.trim()) throw new ProviderError('invalid_input', `${title} 需要提示词`)
  const max = limits?.promptMaxLength
  // 官方会截断超出的部分，提交前就拒绝，免得付费后才发现要求没生效
  if (max !== undefined && Array.from(prompt).length > max)
    throw new ProviderError('invalid_input', `${title} 提示词最多 ${max} 个字符`)
  if (input.duration !== undefined)
    throw new ProviderError('invalid_input', `${title} 请在提示词中描述时长`)
  const options = pickOptions(optionsSchema, asJson(input.extra))
  if (optionsProblem(optionsSchema, options))
    throw new ProviderError('invalid_input', `${title} 专属参数无效`)
  const { ref_audios: refs, enable_aigc_watermark: watermark, ...rest } = options
  const references = arr(refs).map((item): Json =>
    typeof item === 'string' ? { url: item } : asJson(item),
  )
  for (const { start_ms: start, end_ms: end } of references)
    if ((start === undefined) !== (end === undefined) || Number(start) >= Number(end))
      throw new ProviderError('invalid_input', '参考音频片段须同时给出 start_ms 和更大的 end_ms')
  requireWorkspaceHost(ctx, title)

  const rules = { title, requirement: limits?.media?.audio }
  const refAudios = await Promise.all(
    references.map(async (item) => ({
      ...item,
      url: await referenceUrl(String(item.url), ctx, rules),
    })),
  )
  const data = await requestJson(
    ctx,
    MUSIC_PATH,
    {
      model: request.model,
      input: { prompt, ...rest, ...(refAudios.length ? { ref_audios: refAudios } : {}) },
      ...(watermark === undefined ? {} : { parameters: { enable_aigc_watermark: watermark } }),
    },
    { asyncTask: true },
  )
  return { state: 'pending', remoteId: resaleTaskId(data), pollAfterMs: pollAfter(ctx) }
}
