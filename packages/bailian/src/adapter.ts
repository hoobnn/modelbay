/**
 * Bailian `PlatformAdapter` factory. `defineAdapter()` is applied in `index.ts`.
 *
 * The factory takes the declarations as a parameter so request/response logic can be
 * unit-tested without depending on the (parallel-generated) `src/models/**` files.
 */
import {
  defineAdapter,
  ProviderError,
  resolveModel,
  stripModelChannel,
  selectDefaultModel,
  type AdapterContext,
  type AdapterRequest,
  type ModelDeclaration,
  type NormalizedCapability,
  type PlatformAdapter,
  type SubmitResult,
} from '@modelbay/core'
import { chat } from './chat'
import { editImage, generateImage, processImage } from './image'
import type { ImageEditPreparer, ImageProcessPreparer } from './image-edit'
import { liftMcpArguments } from './mcp/arguments'
import { uploadAsset } from './media'
import { generateMusic } from './music'
import { BAILIAN_NATIVE_OPERATIONS, runBailianNative } from './native'
import { synthesizeSpeech, transcribe } from './speech'
import { cancelTask, pollTask } from './tasks'
import { generateVideo } from './video'

/** Select the default model via core (only `active` declarations are eligible). */
export function defaultModel(
  models: readonly ModelDeclaration[],
  capability: NormalizedCapability,
  channel = 'bailian',
): string | null {
  return selectDefaultModel(models, capability, channel)?.channel.id ?? null
}

export interface BailianAdapterOptions {
  /** Pass remote media URLs directly to services that accept them. */
  directMedia?: boolean
  docsUrl?: string
  /**
   * 局部重绘的预处理与上传实现（Node 子路径 `modelbay/bailian/node` 提供）。
   *
   * 没注入时 `image.edit` 报 `invalid_input`，不会发出缺蒙版或缺素材地址的请求。
   */
  edit?: ImageEditPreparer
  /**
   * 精修（AI 放大 / 扩图）的预处理与上传实现（同上）。
   *
   * 没注入时 `image.process` 报 `invalid_input`。
   */
  process?: ImageProcessPreparer
}

export function createBailianAdapter(
  models: ModelDeclaration[],
  options: BailianAdapterOptions = {},
): PlatformAdapter {
  const adapter: PlatformAdapter = {
    id: 'aliyun/bailian',
    title: 'Alibaba Bailian / DashScope',
    channels: ['bailian'],
    models,
    nativeOperations: [...BAILIAN_NATIVE_OPERATIONS],
    nodeOnly: ['image-edit'],
    docsUrl: options.docsUrl ?? 'https://help.aliyun.com/zh/model-studio/',

    async submit(raw: AdapterRequest, ctx: AdapterContext): Promise<SubmitResult> {
      const bare = stripModelChannel(raw.model, ['bailian'])
      const match = resolveModel(models, bare)
      const id = match?.channel.id ?? bare
      const request = {
        ...raw,
        model: id,
        input: liftMcpArguments(raw.capability, id, raw.input as Record<string, unknown>),
      } as AdapterRequest
      const { capability, model } = request
      if (model === 'qwen3-tts-instruct-flash')
        throw new ProviderError(
          'invalid_input',
          'qwen3-tts-instruct-flash 已下线；请选择 qwen3-tts-flash，语气指令请使用豆包语音',
        )
      // 远端模型列表里的对话模型没有静态声明，放行；其余必须是声明过的百炼模型
      const resolved = match && { ...match, directMedia: options.directMedia }
      if ((resolved && resolved.channel.channel !== 'bailian') || bare.includes(':'))
        throw new ProviderError(
          'invalid_input',
          `${raw.model} 不在按量渠道内，请检查渠道前缀 ${resolved?.channel.channel ?? bare.split(':')[0]}`,
        )
      if (
        !resolved?.declaration.capabilities.includes(capability) &&
        !(request.remoteOnly && capability === 'text.chat')
      )
        throw new ProviderError('invalid_input', `百炼模型 ${model} 不支持 ${capability}`)
      switch (capability) {
        case 'text.chat':
          return chat(request, ctx, resolved)
        case 'audio.transcribe':
          return transcribe(request, ctx, resolved!, models)
        case 'image.generate':
          return generateImage(request, ctx, resolved!)
        case 'audio.speech':
          return synthesizeSpeech(request, ctx, resolved!, models)
        case 'audio.music':
          return generateMusic(request, ctx, resolved!)
        case 'video.generate':
          return generateVideo(request, ctx, resolved!)
        case 'image.edit':
          return editImage(request, ctx, resolved!, options.edit)
        case 'image.process':
          return processImage(request, ctx, resolved!, options.process)
        default:
          throw new ProviderError('invalid_input', `百炼暂不支持 ${capability}`)
      }
    },

    poll: pollTask,
    cancel: cancelTask,

    async native(
      op: string,
      params: Record<string, unknown>,
      ctx: AdapterContext,
    ): Promise<unknown> {
      return runBailianNative(op, params, ctx, models, uploadAsset)
    },
  }
  return defineAdapter(adapter)
}

/** Capabilities that need the Node-only `modelbay/bailian/node` subpath. */
export const NODE_ONLY_CAPABILITIES = ['image.edit', 'image.process'] as const
