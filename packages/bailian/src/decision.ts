/**
 * 决策模型（`/compatible-mode/v1/systemone`）。按量与套餐渠道的请求相同，只有域名和密钥不同。
 * 2026-12-22 核对 https://docs.bailian.console.aliyun.com/zh/model-studio/decision-model-api
 */
import {
  ProviderError,
  type AdapterContext,
  type ChannelRef,
  type ModelDeclaration,
} from '@modelbay/core'
import { asJson, isJson, requestJson, requireWorkspaceHost, type Json } from './http'
import { optionsProblem } from './options'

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

export function requestDecision(
  declaration: ModelDeclaration,
  ref: ChannelRef,
  params: Json,
  ctx: AdapterContext,
): Promise<Json> {
  if (!declaration.native?.includes('decision') || !ref.endpoint)
    throw new ProviderError('invalid_input', `${ref.id} 不支持决策`)
  const input = decisionInput(declaration.optionsSchema, params)
  // DashScope 公共域名上没有这个接口（2026-12-22 实测返回 404）
  requireWorkspaceHost(ctx, ref.id, '；已订阅 Token Plan 的可改用 bailian-plan: 或 qwen-plan: 前缀')
  return requestJson(ctx, ref.endpoint, { model: ref.id, ...input })
}
