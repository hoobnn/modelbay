import type {
  Experimental_VideoModelV4,
  Experimental_VideoModelV4CallOptions as CallOptions,
  JSONObject,
} from '@ai-sdk/provider'
import { ProviderError, type VideoExecution } from '@modelbay/core'
import { asJson, type Json } from '../http'
import { jsonTransport, providerError } from './transport'

/** V4 accepts pre-resolved media and returns a resumable operation without polling. */
async function start(
  model: Experimental_VideoModelV4,
  input: VideoExecution,
  providerOptions: Record<string, Json>,
  frames?: Pick<CallOptions, 'frameImages' | 'inputReferences'>,
): Promise<string> {
  if (!model.doStart) throw new ProviderError('unavailable', '当前执行器不支持异步提交')
  try {
    const { operation } = await model.doStart({
      prompt: input.prompt,
      n: 1,
      aspectRatio: input.aspectRatio as CallOptions['aspectRatio'],
      // 两家 provider 还接受分辨率档位，通用类型只列出了像素尺寸。
      resolution: input.resolution as CallOptions['resolution'],
      duration: input.duration,
      seed: input.seed,
      generateAudio: input.audio,
      image: undefined,
      fps: undefined,
      frameImages: frames?.frameImages,
      inputReferences: frames?.inputReferences,
      providerOptions: providerOptions as Record<string, JSONObject>,
      abortSignal: input.signal,
    })
    const id = asJson(operation).taskId
    if (typeof id === 'string' && id) return id
  } catch (cause) {
    const known = providerError(cause)
    if (known) throw known
  }
  // 原始异常可能携带请求体或临时素材地址。
  throw new ProviderError('unknown', '视频提交未取得有效任务 ID，请勿自动重提', {
    outcome: 'unknown',
    retryable: false,
  })
}

async function seedance(input: VideoExecution) {
  const { createByteDance } = await import('@ai-sdk/bytedance')
  const frameImages: NonNullable<CallOptions['frameImages']> = []
  const inputReferences: NonNullable<CallOptions['inputReferences']> = []
  for (const { type, url } of input.media) {
    if (type === 'first_frame' || type === 'last_frame')
      frameImages.push({ frameType: type, image: { type: 'url', url } })
    else {
      // asset:// 地址没有可用于判断媒体类型的扩展名。
      const kind = type.slice('reference_'.length)
      inputReferences.push({ type: 'url', url, mediaType: `${kind}/*` })
    }
  }
  const provider = createByteDance(
    jsonTransport({
      baseURL: input.baseURL,
      post(body) {
        // SDK 省略单张首帧的 role。国内接口显式区分首帧与单张参考图。
        if (frameImages.length === 1 && frameImages[0]?.frameType === 'first_frame') {
          const payload = asJson(JSON.parse(body))
          const frame =
            Array.isArray(payload.content) &&
            payload.content.find((item) => asJson(item).type === 'image_url')
          if (!frame) throw new ProviderError('invalid_input', '方舟视频请求缺少首帧')
          frame.role = 'first_frame'
          body = JSON.stringify(payload)
        }
        return input.post(body)
      },
    }),
  )
  return start(
    provider.video(input.model),
    input,
    { bytedance: input.parameters },
    {
      frameImages,
      inputReferences: inputReferences.length ? inputReferences : undefined,
    },
  )
}

export async function startVideo(
  input: VideoExecution,
  submitNative?: () => Promise<string>,
): Promise<string> {
  if (input.protocol === 'seedance') return seedance(input)
  const {
    watermark = false,
    prompt_extend,
    reference_task_type,
    return_last_frame,
    output_format,
    ...custom
  } = input.parameters
  // 未收录的型号会被 SDK 按旧版协议处理，丢失 media / ratio。提交前选定唯一的协议。
  const { alibabaModelCapabilities, createAlibaba } = await import('@ai-sdk/alibaba')
  const video = alibabaModelCapabilities(input.model)?.endpoints.video
  if (
    video?.providerOptions?.media?.support !== true ||
    video.providerOptions.referenceTaskType?.support !== true ||
    Object.keys(custom).length
  ) {
    if (submitNative) return submitNative()
    throw new ProviderError('unavailable', '当前执行器不支持该视频协议')
  }
  const { apiKey, fetch } = jsonTransport({
    baseURL: input.baseURL,
    async post(body) {
      const data = await input.post(body)
      // SDK 的提交响应要求 task_status。只有 task_id 时保留远端 ID，由原渠道续查。
      const output = asJson(data.output)
      if (output.task_id && output.task_status == null) output.task_status = 'PENDING'
      return data
    },
  })
  const provider = createAlibaba({ videoBaseURL: input.baseURL, apiKey, fetch })
  return start(provider.video(input.model), input, {
    alibaba: {
      media: input.media,
      watermark,
      promptExtend: prompt_extend,
      referenceTaskType: reference_task_type,
      returnLastFrame: return_last_frame,
      outputFormat: output_format,
    },
  })
}
