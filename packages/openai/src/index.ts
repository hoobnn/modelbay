/**
 * `@modelbay/openai` — OpenAI and OpenAI-compatible adapters.
 *
 * - `openaiAdapter` (channel `openai`): the official `https://api.openai.com/v1` API.
 * - `openaiCompatibleAdapter` (channel `openai-compatible`): a single custom
 *   Chat Completions channel whose Base URL / model id are supplied by the host.
 *
 * 官方渠道的 text.chat 走 `/responses`（加密思考续传），兼容渠道走流式
 * `/chat/completions`（SSE 必须以 `[DONE]` 结束）。The root entry is runtime-agnostic;
 * sharp-based mask inversion lives in the optional `modelbay/openai/node`
 * subpath.
 */
import {
  ProviderError,
  defineAdapter,
  stripModelChannel,
  resolveModel,
  type AdapterContext,
  type AdapterRequest,
  type CapabilityInput,
  type ModelDeclaration,
  type PlatformAdapter,
  type SubmitResult,
} from '@modelbay/core'
import { responsesRequest } from './native'
export { nativeOperationSchemas } from './native'
import { all } from './models/index'
import { classifyOpenAI, compatibleChat, OPENAI_BASE, responsesChat } from './chat'
import {
  bearerJsonHeaders,
  asJson,
  openAiModelList,
  httpError,
  send,
  request,
  type Json,
  type TransportMessages,
} from '@modelbay/shared'
import { normalizedBase } from './config'
import { buildEditBody, buildImageBody, generateOpenAIImage, parseImageResponse } from './media'
import type { OpenAIAdapterOptions } from './mask'
import { embed } from './embed'

export type { EditMaskInput, EditMaskPreparer, ImageBytes, PreparedEdit } from './mask'
export type { OpenAIAdapterOptions } from './mask'
export { compatibleBaseURL, normalizedBase } from './config'

const DOCS = 'https://developers.openai.com/api/docs'

type Kind = 'openai' | 'compatible'

const channelOf = (kind: Kind) => (kind === 'openai' ? 'openai' : 'openai-compatible')

/** Channels covered by this package. */
export const channels: string[] = ['openai', 'openai-compatible']
/** OpenAI 与 OpenAI 兼容渠道的全部模型声明。 */
export const models = all

function label(kind: Kind): string {
  return kind === 'openai' ? 'OpenAI' : '兼容渠道'
}

function messages(kind: Kind): TransportMessages {
  if (kind === 'compatible')
    return {
      cancelled: '兼容渠道提交可能已受理，请勿直接重提',
      network: '兼容渠道提交状态未知，请勿直接重提',
    }
  return {
    cancelled: `${label(kind)}请求已取消；生成提交可能已受理`,
    network: `${label(kind)}网络请求失败；生成提交结果未知，请勿直接重提`,
  }
}

/**
 * 密钥名：官方渠道 `OPENAI_API_KEY`；兼容渠道接受 `COMPATIBLE_API_KEY`（宿主常用的命名，
 * 先查，避免宿主对未声明密钥直接拒绝）或 `OPENAI_COMPATIBLE_API_KEY`。前后空白一律去掉。
 */
function requireKey(kind: Kind, ctx: AdapterContext): string {
  const key =
    kind === 'openai'
      ? ctx.secret('OPENAI_API_KEY')?.trim()
      : (ctx.secret('COMPATIBLE_API_KEY') ?? ctx.secret('OPENAI_COMPATIBLE_API_KEY'))?.trim()
  if (!key)
    throw new ProviderError('auth', kind === 'openai' ? '请填写 OpenAI API Key' : '请填写 API Key')
  return key
}

/**
 * Base URL for the compatible channel. 优先取宿主透传的 `ctx.settings.baseURL`，
 * 其次 `input.extra.baseURL`（单次请求覆盖），最后是 `OPENAI_COMPATIBLE_BASE_URL`
 * 配置项。Public URLs are validated by `normalizedBase`.
 */
function baseFor(kind: Kind, ctx: AdapterContext, extra: Json): string {
  if (kind === 'openai') return OPENAI_BASE
  const fromSettings = ctx.settings?.baseURL
  const raw =
    typeof fromSettings === 'string' && fromSettings
      ? fromSettings
      : typeof extra.baseURL === 'string'
        ? extra.baseURL
        : ctx.secret('OPENAI_COMPATIBLE_BASE_URL')
  if (!raw) throw new ProviderError('invalid_input', '请填写兼容渠道 Base URL')
  return normalizedBase(raw)
}

/** 兼容渠道的真实模型 ID：宿主设置里的 `model` 优先（宿主可能用自己的身份串做 req.model）。 */
function compatibleModel(ctx: AdapterContext, fallback: string): string {
  const configured = ctx.settings?.model
  return typeof configured === 'string' && configured ? configured : fallback
}

async function submit(
  req: AdapterRequest,
  ctx: AdapterContext,
  kind: Kind,
  models: ModelDeclaration[],
  options: OpenAIAdapterOptions,
): Promise<SubmitResult> {
  const key = requireKey(kind, ctx)
  const input = req.input as CapabilityInput<'text.chat'> &
    Partial<CapabilityInput<'image.generate'>> &
    Partial<CapabilityInput<'image.edit'>>
  const extra = asJson(input.extra ?? {})
  const base = baseFor(kind, ctx, extra)
  const known = resolveModel(models, req.model)
  const declaration = known?.declaration
  const wireId = known?.channel.id ?? stripModelChannel(req.model, [channelOf(kind)])
  const model = kind === 'compatible' ? compatibleModel(ctx, wireId) : wireId
  if (kind === 'openai' && !req.remoteOnly) {
    if (!declaration || known?.custom || !declaration.capabilities.includes(req.capability))
      throw new ProviderError('invalid_input', 'OpenAI 模型不支持该能力，请重新选择模型')
  }
  const tag = label(kind)
  const transport = messages(kind)

  if (req.capability === 'text.chat') {
    const chat = input as CapabilityInput<'text.chat'>
    if (kind === 'openai')
      return responsesChat({
        ctx,
        model,
        apiKey: key,
        label: tag,
        input: chat,
        messages: transport,
        declaration,
        temperatureDisabled: declaration?.limits?.temperature === false,
      })
    return compatibleChat({
      ctx,
      baseURL: base,
      model,
      apiKey: key,
      label: tag,
      input: chat,
      messages: transport,
      structured: ctx.settings?.structured === 'json_schema' ? 'json_schema' : 'json_object',
    })
  }

  if (req.capability === 'image.generate' || req.capability === 'image.edit') {
    const built =
      req.capability === 'image.edit'
        ? await buildEditBody(
            model,
            input as CapabilityInput<'image.edit'>,
            ctx,
            tag,
            options.editMask,
            declaration,
          )
        : await buildImageBody(
            model,
            input as CapabilityInput<'image.generate'>,
            ctx,
            tag,
            declaration,
          )
    // SDK 的编辑接口用 multipart，普通生成的响应也不会保留 encrypted_edit_state。
    if (kind === 'openai' && declaration && !built.edit && extra.return_edit_state !== true) {
      return generateOpenAIImage(
        built,
        {
          baseURL: base,
          post: (body) =>
            send(
              ctx,
              base + '/images/generations',
              { method: 'POST', headers: bearerJsonHeaders(key), body },
              transport,
            ),
          responseError: (status, body) =>
            httpError({
              label: tag,
              status,
              body,
              method: 'POST',
              secrets: [key],
              classify: classifyOpenAI,
            }),
        },
        ctx,
      )
    }
    const { store, previous_request_id: previous, encrypted_edit_state: state } = built.body
    // 仅在调用方要求保存或续用已保存的编辑时返回请求 ID，不能以 ID 推断项目已开启保存。
    const returnId = built.edit && (store === true || (previous !== undefined && store !== false))
    let requestId: string | undefined
    const data = await request({
      ctx,
      url: `${base}${built.edit ? '/images/edits' : '/images/generations'}`,
      method: 'POST',
      headers: bearerJsonHeaders(key),
      body: JSON.stringify(built.body),
      label: tag,
      messages: transport,
      secrets: [
        key,
        typeof state === 'string' ? state : undefined,
        typeof previous === 'string' ? previous : undefined,
      ],
      classify: classifyOpenAI,
      onHeaders(headers) {
        if (returnId) requestId = headers.get('x-request-id')?.trim() || undefined
      },
    })
    return parseImageResponse(data, built.format, {
      requestId,
      returnEditState: extra.return_edit_state === true,
    })
  }

  // text.embed 的输入不是 CapabilityInputs 的成员，按字符串比较
  if (kind === 'openai' && String(req.capability) === 'text.embed')
    return embed({
      ctx,
      baseURL: base,
      model,
      input: asJson(req.input),
      declaration,
      post: (body) =>
        request({
          ctx,
          url: `${base}/embeddings`,
          method: 'POST',
          headers: bearerJsonHeaders(key),
          body,
          label: tag,
          messages: transport,
          secrets: [key],
          classify: classifyOpenAI,
        }),
    })

  throw new ProviderError('invalid_input', `${tag} 不支持此能力：${req.capability}`)
}

function makeAdapter(
  kind: Kind,
  models: ModelDeclaration[],
  options: OpenAIAdapterOptions,
): PlatformAdapter {
  return defineAdapter({
    id: kind === 'openai' ? 'openai/api' : 'openai/compatible',
    title: label(kind),
    channels: [channelOf(kind)],
    models,
    nativeOperations: kind === 'openai' ? ['listModels', 'raw-request'] : ['listModels'],
    docsUrl: DOCS,
    nodeOnly: ['node'],
    submit: (req, ctx) => submit(req, ctx, kind, models, options),
    // 官方与兼容渠道的聊天 / 生图都是同步接口，没有异步任务可轮询。
    poll: () =>
      Promise.reject(
        new ProviderError(
          'invalid_input',
          `${label(kind)} 的聊天与图片接口均为同步调用，没有异步任务可轮询`,
        ),
      ),
    native: async (op, params, ctx) => {
      if (kind === 'openai' && op === 'raw-request')
        return responsesRequest(asJson(params), ctx, requireKey(kind, ctx), messages(kind))
      if (op !== 'listModels') throw new ProviderError('invalid_input', `未知的 native 操作：${op}`)
      const key = requireKey(kind, ctx)
      const base = baseFor(kind, ctx, {})
      const data = await request({
        ctx,
        url: `${base}/models`,
        method: 'GET',
        headers: bearerJsonHeaders(key),
        label: label(kind),
        messages: messages(kind),
        secrets: [key],
        classify: classifyOpenAI,
      })
      // 兼容渠道上的模型都是对话模型，给宿主一个类型提示
      return openAiModelList(data, kind === 'compatible' ? { kind: 'llm' } : {})
    },
  })
}

/**
 * OpenAI 官方渠道适配器工厂。
 *
 * `image.edit` 的蒙版 alpha 转换是 Node 专属能力，由宿主从
 * `modelbay/openai/node` 注入 `editMask`。
 */
export function createOpenAIAdapter(
  models: ModelDeclaration[],
  options: OpenAIAdapterOptions = {},
): PlatformAdapter {
  return makeAdapter('openai', models, options)
}

/** OpenAI 兼容渠道适配器工厂（与官方渠道同一套注入点）。 */
export function createOpenAICompatibleAdapter(
  models: ModelDeclaration[],
  options: OpenAIAdapterOptions = {},
): PlatformAdapter {
  return makeAdapter('compatible', models, options)
}

/** OpenAI official API adapter (channel `openai`). */
export const openaiAdapter: PlatformAdapter = createOpenAIAdapter(models)
/** OpenAI-compatible channel adapter (channel `openai-compatible`). */
export const openaiCompatibleAdapter: PlatformAdapter = createOpenAICompatibleAdapter(models)
export { openaiPlatform } from './platform'
