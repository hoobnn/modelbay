import { createOpenAI, type OpenAIImageModelGenerationOptions } from '@ai-sdk/openai'
import { ProviderError, type ImageExecution, type ImageExecutionResult } from '@modelbay/core'
import { APICallError, generateImage, TypeValidationError } from 'ai'
import { asJson, parseJsonText } from '../http'
import { providerError, transport } from './transport'

/** The provider reports SVG authoring tokens separately from image tokens. */
function totalTokens(regular: number | undefined, svg: unknown) {
  if (typeof svg !== 'number' || !Number.isFinite(svg) || svg < 0) return regular
  return (regular ?? 0) + svg
}

export async function generate(
  request: Extract<ImageExecution, { protocol: 'openai-images' }>,
): Promise<ImageExecutionResult> {
  const { size, ...fields } = request.parameters
  const options = Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  ) as OpenAIImageModelGenerationOptions
  try {
    const result = await generateImage({
      model: createOpenAI(transport(request)).image(request.model),
      prompt: request.prompt,
      n: request.count,
      // 一次生成一组，防止 SDK 按默认批量拆成多次计费请求。
      maxImagesPerCall: request.count,
      maxRetries: 0,
      // 平台已校验像素尺寸或 OpenAI 扩展的 auto。
      size: size as `${number}x${number}`,
      abortSignal: request.signal,
      providerOptions: { openai: options },
    })
    const svg = asJson(asJson(result.providerMetadata.openai?.images?.[0]).svgUsage)
    return {
      images: result.images.map((image) => ({ data: image.base64 })),
      usage: {
        inputTokens: totalTokens(result.usage.inputTokens, svg.inputTokens),
        outputTokens: totalTokens(result.usage.outputTokens, svg.outputTokens),
      },
    }
  } catch (cause) {
    const known = providerError(cause)
    if (known) throw known
    if (APICallError.isInstance(cause) && cause.statusCode !== undefined) {
      // 非 2xx 时 provider 解析错误体。HTTP 200 内的业务错误则会触发图片响应校验失败。
      const body = TypeValidationError.isInstance(cause.cause) ? cause.cause.value : cause.data
      if (cause.statusCode >= 400 || asJson(body).error != null)
        throw request.responseError(
          cause.statusCode,
          body ?? parseJsonText(cause.responseBody ?? ''),
        )
    }
    if (request.signal.aborted)
      throw new ProviderError('cancelled', 'OpenAI 请求已取消，生成提交可能已受理', {
        outcome: 'unknown',
      })
    throw new ProviderError('unknown', 'OpenAI 图片响应无效，提交可能已计费，请勿直接重提', {
      outcome: 'unknown',
      retryable: false,
    })
  }
}
