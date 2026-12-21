import { createByteDance } from '@ai-sdk/bytedance'
import { ProviderError, type ImageExecution, type ImageExecutionResult } from '@modelbay/core'
import { asJson } from '../http'
import { jsonTransport, providerError } from './transport'

export async function generate(
  request: Extract<ImageExecution, { protocol: 'seedream' }>,
): Promise<ImageExecutionResult> {
  // SDK 只解析 b64_json。保留下载地址和逐项错误的位置，再填入 SDK 解析的图片。
  const images: ImageExecutionResult['images'] = []
  const inline: number[] = []
  const provider = createByteDance(
    jsonTransport({
      baseURL: request.baseURL,
      async post(body) {
        const response = await request.post(body)
        if (!Array.isArray(response.data) || !response.data.length)
          throw new ProviderError('unknown', '火山方舟响应缺少图片')
        const data = response.data.filter((item) => {
          const { error, b64_json, url, output_format } = asJson(item)
          const index =
            images.push({
              format: typeof output_format === 'string' ? output_format : undefined,
              url: typeof url === 'string' ? url : undefined,
              error,
            }) - 1
          if (error || typeof b64_json !== 'string' || !b64_json) return false
          inline.push(index)
          return true
        })
        return { ...response, data }
      },
    }),
  )
  const { output_format, ...options } = request.parameters
  try {
    const result = await provider.image(request.model).doGenerate({
      prompt: request.prompt,
      files: request.references.map((url) => ({ type: 'url', url })),
      n: 1,
      size: undefined,
      aspectRatio: undefined,
      seed: undefined,
      mask: undefined,
      providerOptions: {
        bytedance: {
          ...options,
          outputFormat: typeof output_format === 'string' ? output_format : undefined,
          ...(request.count > 1
            ? { sequentialImageGeneration: 'auto', maxImages: request.count }
            : {}),
        },
      },
      abortSignal: request.signal,
    })
    if (inline.length !== result.images.length) throw new Error('Missing generated image')
    inline.forEach((slot, i) => {
      images[slot]!.data = result.images[i]
    })
    return { images }
  } catch (cause) {
    throw (
      providerError(cause) ??
      new ProviderError('unknown', '方舟图片响应无效，请勿自动重提', { outcome: 'unknown' })
    )
  }
}
