/**
 * 百炼与千问 AI 平台的 Token Plan。套餐独立鉴权，协议与按量渠道共用。
 * 2026-12-18 核对各平台的兼容入口与原生端点
 * https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-integration-overview
 * https://platform.qianwenai.com/docs/token-plan/best-practices/integration-overview
 */
import {
  defineAdapter,
  ProviderError,
  isSelectable,
  resolveModel,
  selectDefaultModel,
  selectNativeModel,
  type AdapterContext,
  type ModelDeclaration,
  type PlatformAdapter,
} from '@modelbay/core'
import { createBailianAdapter, type BailianAdapterOptions } from './adapter'
import { API_KEY_NAMES, asJson, isJson, requestJson, type Json } from './http'
import { optionsProblem } from './options'

export const PLAN_CHANNEL = 'bailian-plan'
export const PLAN_API_KEY = 'BAILIAN_TOKEN_PLAN_API_KEY'
export const PLAN_BASE_URL = 'https://token-plan.cn-beijing.maas.aliyuncs.com'
export const QWEN_PLAN_CHANNEL = 'qwen-plan'
export const QWEN_PLAN_API_KEY = 'QWEN_TOKEN_PLAN_API_KEY'
export const QWEN_PLAN_BASE_URL = 'https://token-plan.maas.qianwenaiapi.com'

export const tokenPlans = {
  [PLAN_CHANNEL]: {
    key: PLAN_API_KEY,
    base: PLAN_BASE_URL,
    title: '阿里云百炼 Token Plan',
    docsUrl: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-overview',
  },
  [QWEN_PLAN_CHANNEL]: {
    key: QWEN_PLAN_API_KEY,
    base: QWEN_PLAN_BASE_URL,
    title: '千问 AI 平台 Token Plan',
    docsUrl: 'https://platform.qianwenai.com/docs/token-plan/overview',
  },
} as const

export type TokenPlanChannel = keyof typeof tokenPlans

const BASE_URL_NAMES = new Set(['BAILIAN_BASE_URL', 'DASHSCOPE_BASE_URL'])

/** 提交、查询、取消和原生操作都使用同一个套餐域名和专属凭证。 */
function planContext(ctx: AdapterContext, channel: TokenPlanChannel): AdapterContext {
  const plan = tokenPlans[channel]
  const key = ctx.secret(plan.key)?.trim()
  if (!key) throw new ProviderError('auth', `请先配置 ${plan.key}`)
  return {
    ...ctx,
    secret: (name) =>
      (API_KEY_NAMES as readonly string[]).includes(name)
        ? key
        : BASE_URL_NAMES.has(name)
          ? plan.base
          : ctx.secret(name),
  }
}

function decisionInput(schema: Json | undefined, params: Json): Json {
  const { state, questions, image, images } = params
  if (
    !schema ||
    optionsProblem(schema, params) ||
    !isJson(questions) ||
    !Object.keys(questions).length
  )
    throw new ProviderError('invalid_input', '决策需要 state 和有效的 questions')
  const refs: unknown[] = []
  for (const item of [params, ...Object.values(questions).map(asJson)]) {
    if (item.image !== undefined && item.images !== undefined)
      throw new ProviderError('invalid_input', '决策图片请选用 image 或 images')
    if (item.image !== undefined) refs.push(item.image)
    if (Array.isArray(item.images)) refs.push(...item.images)
  }
  const max = asJson(asJson(schema.properties).images).maxItems
  if (typeof max === 'number' && refs.length > max)
    throw new ProviderError('invalid_input', `一次决策最多使用 ${max} 张图片`)
  if (
    refs.some(
      (item) =>
        typeof asJson(item).url !== 'string' ||
        !/^(?:https?:\/\/\S+|data:image\/[^;]+;base64,.+)$/i.test(String(asJson(item).url)),
    )
  )
    throw new ProviderError('invalid_input', '决策图片需要公网 URL 或图片 Data URL')
  return { state, questions, image, images }
}

function createPlanAdapter(
  channel: TokenPlanChannel,
  models: ModelDeclaration[],
  options: BailianAdapterOptions,
): PlatformAdapter {
  const plan = tokenPlans[channel]
  const planModels = models.filter((model) => model.channels.some((ref) => ref.channel === channel))
  // 内层复用协议实现，仅挂载当前套餐的 ID、端点与默认标记。
  const inner = createBailianAdapter(
    planModels.map((model) => ({
      ...model,
      channels: model.channels
        .filter((ref) => ref.channel === channel)
        .map((ref) => ({ ...ref, channel: 'bailian' })),
    })),
    { ...options, directMedia: true },
  )

  function resolve(id: string) {
    const bare = id.startsWith(`${channel}:`) ? id.slice(channel.length + 1) : id
    if (!bare.trim()) throw new ProviderError('invalid_input', `请显式指定${plan.title} 的模型 ID`)
    const resolved = resolveModel(planModels, `${channel}:${bare}`)
    if (!resolved || !isSelectable(resolved.declaration))
      throw new ProviderError('invalid_input', `${id} 不在${plan.title} 套餐内`)
    return resolved
  }

  return defineAdapter({
    id: `aliyun/${channel}`,
    title: plan.title,
    channels: [channel],
    models: planModels,
    nativeOperations: ['asr', 'decision'],
    docsUrl: plan.docsUrl,
    async submit(request, ctx) {
      const resolved = resolve(request.model)
      if (!resolved.declaration.capabilities.includes(request.capability))
        throw new ProviderError('invalid_input', `${request.model} 不支持 ${request.capability}`)
      return inner.submit({ ...request, model: resolved.channel.id }, planContext(ctx, channel))
    },
    poll: async (id, ctx) => inner.poll!(id, planContext(ctx, channel)),
    cancel: async (id, ctx) => inner.cancel!(id, planContext(ctx, channel)),
    async native(op, params, ctx) {
      if (op !== 'asr' && op !== 'decision')
        throw new ProviderError('invalid_input', `${plan.title} 不支持 ${op}`)
      const selected =
        op === 'decision'
          ? selectNativeModel(planModels, op, channel)
          : selectDefaultModel(planModels, 'audio.transcribe', channel)
      const { declaration, channel: ref } = resolve(
        typeof params.model === 'string' ? params.model : (selected?.channel.id ?? ''),
      )
      if (op === 'decision') {
        if (!declaration.native?.includes(op) || !ref.endpoint)
          throw new ProviderError('invalid_input', `${ref.id} 不支持决策`)
        const input = decisionInput(declaration.optionsSchema, params)
        return requestJson(planContext(ctx, channel), ref.endpoint, { model: ref.id, ...input })
      }
      if (!declaration.capabilities.includes('audio.transcribe'))
        throw new ProviderError('invalid_input', `${ref.id} 不支持语音识别`)
      return inner.native!(op, { ...params, model: ref.id }, planContext(ctx, channel))
    },
  })
}

export function createBailianPlanAdapter(
  models: ModelDeclaration[],
  options: BailianAdapterOptions = {},
): PlatformAdapter {
  return createPlanAdapter(PLAN_CHANNEL, models, options)
}

export function createQwenPlanAdapter(
  models: ModelDeclaration[],
  options: BailianAdapterOptions = {},
): PlatformAdapter {
  return createPlanAdapter(QWEN_PLAN_CHANNEL, models, options)
}
