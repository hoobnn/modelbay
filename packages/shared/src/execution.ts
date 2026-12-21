/** Select an implementation per request. Never retry or switch executors after an error. */
import {
  ProviderError,
  type AdapterContext,
  type ChatExecution,
  type EmbeddingExecution,
  type ImageExecution,
  type ModelExecutor,
  type SubmitResult,
  type VideoExecution,
} from '@modelbay/core'
import { vercelExecutor as defaults } from './vercel'
import type { Json } from './http'

type Host = Pick<AdapterContext, 'executor'>

// 所有实现共用一个发送许可。返回后释放，禁止重复提交或异步补发。
async function execute<T extends { signal: AbortSignal; post(body: string): Promise<unknown> }, R>(
  request: T,
  run: (bound: T) => Promise<R>,
): Promise<R> {
  let sent = false
  let active = true
  const { signal } = request
  function checkSignal() {
    if (!signal.aborted) return
    const timeout = signal.reason instanceof Error && signal.reason.name === 'TimeoutError'
    throw new ProviderError(
      timeout ? 'timeout' : 'cancelled',
      timeout ? '请求已超时' : '请求已取消',
      {
        retryable: false,
        ...(sent ? { outcome: 'unknown' as const } : {}),
      },
    )
  }
  checkSignal()
  try {
    return await run({
      ...request,
      async post(body: string) {
        if (!active || sent)
          throw new ProviderError('unknown', '本次请求已结束或已提交，不能再发送', {
            ...(sent ? { outcome: 'unknown' as const } : {}),
            retryable: false,
          })
        checkSignal()
        sent = true
        return request.post(body)
      },
    })
  } catch (cause) {
    if (cause instanceof ProviderError) throw cause
    checkSignal()
    // 执行器异常可能含请求头或素材地址，不向宿主传递原始对象。
    throw new ProviderError('unknown', '模型执行失败，未自动重试', {
      retryable: false,
      ...(sent ? { outcome: 'unknown' as const } : {}),
    })
  } finally {
    active = false
  }
}

export function executeChat(ctx: Host, input: ChatExecution): ReturnType<ModelExecutor['chat']> {
  return execute(input, (request) =>
    ctx.executor?.chat ? ctx.executor.chat(request) : defaults.chat(request),
  )
}

export function executeImage(ctx: Host, input: ImageExecution): ReturnType<ModelExecutor['image']> {
  return execute(input, (request) =>
    ctx.executor?.image ? ctx.executor.image(request) : defaults.image(request),
  )
}

export function executeEmbedding(
  ctx: Host,
  input: EmbeddingExecution,
): ReturnType<ModelExecutor['embed']> {
  return execute(input, (request) =>
    ctx.executor?.embed ? ctx.executor.embed(request) : defaults.embed(request),
  )
}

export async function startVideoTask(
  ctx: Host,
  input: VideoExecution,
  pollAfterMs: number,
  native?: (request: VideoExecution) => Promise<string>,
): Promise<SubmitResult> {
  const remoteId = await execute(input, (request) => {
    const submitNative = native && (() => native(request))
    return ctx.executor?.startVideo
      ? ctx.executor.startVideo(request, submitNative)
      : defaults.startVideo(request, submitNative)
  })
  if (typeof remoteId !== 'string' || !remoteId)
    throw new ProviderError('unknown', '视频提交未取得有效任务 ID，请勿自动重提', {
      outcome: 'unknown',
      retryable: false,
    })
  return { state: 'pending', remoteId, pollAfterMs }
}

export async function* jsonEvents(ctx: Host, stream: Response['body']): AsyncIterable<Json | null> {
  if (!stream) return
  if (ctx.executor?.events) yield* ctx.executor.events(stream)
  else yield* defaults.events(stream)
}
