/**
 * Token Plan 语音会话使用带 Bearer 鉴权的 WebSocket 文本帧。
 * https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-realtime-voice
 * https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-audio-realtime-server-events
 * https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice
 * 核对日期 2026-12-18。
 */
import { ProviderError, isSelectable, type RealtimeSession } from '@modelbay/core'
import { asJson, scrub, type Json } from '../http'
import { all } from '../models/index'
import { tokenPlans, type TokenPlanChannel } from '../plan'

export interface TokenPlanVoiceOptions {
  channel: TokenPlanChannel
  /** Defaults to process.env. Only this channel's subscription key is read. */
  env?: Readonly<Record<string, string | undefined>>
  voice?: string
  instructions?: string
  signal?: AbortSignal
  /** Server events including transcripts and turn boundaries. */
  onEvent?(event: Readonly<Json>): void
}

/**
 * Open a full-duplex session with server-side voice activity detection.
 * Send mono PCM16 at 16 kHz and receive mono PCM16 at 24 kHz.
 * Close the session or abort the signal to stop streaming.
 */
export async function openTokenPlanVoiceSession(
  options: TokenPlanVoiceOptions,
): Promise<RealtimeSession> {
  const { channel, signal } = options
  if (!Object.hasOwn(tokenPlans, channel))
    throw new ProviderError('invalid_input', '实时语音需要指定 Token Plan 渠道')
  const plan = tokenPlans[channel]
  const key = (options.env ?? process.env)[plan.key]?.trim()
  if (!key) throw new ProviderError('auth', `请先配置 ${plan.key}`)
  const model = all.find(
    (item) =>
      item.session === 'realtime-voice' &&
      isSelectable(item) &&
      item.channels.some((ref) => ref.channel === channel),
  )
  const ref = model?.channels.find((item) => item.channel === channel)
  if (!ref?.endpoint) throw new ProviderError('unavailable', '当前套餐没有可用的实时语音模型')
  const defaults = asJson(model?.optionsSchema?.properties)
  const url = new URL(ref.endpoint, plan.base)
  url.protocol = 'wss:'
  url.searchParams.set('model', ref.id)
  const { WebSocket } = await import('ws').catch(() => {
    throw new ProviderError('unavailable', '实时语音需要安装可选依赖 ws')
  })
  const cancelled = () => new ProviderError('cancelled', '实时语音会话已关闭')
  if (signal?.aborted) throw cancelled()

  return new Promise<RealtimeSession>((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${key}` } })
    const queue: Uint8Array[] = []
    const waiters: Array<{ resolve: (data: Uint8Array) => void; reject: (error: Error) => void }> =
      []
    let error: ProviderError | undefined
    let phase: 'connecting' | 'updating' | 'ready' = 'connecting'
    const timer = setTimeout(() => finish(new ProviderError('timeout', '实时语音握手超时')), 30000)
    const close = () => finish(cancelled())
    function finish(reason: ProviderError) {
      if (error) return
      error = reason
      clearTimeout(timer)
      signal?.removeEventListener('abort', close)
      queue.length = 0
      for (const waiter of waiters.splice(0)) waiter.reject(reason)
      if (phase !== 'ready') reject(reason)
      if (ws.readyState === WebSocket.CONNECTING) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) ws.close()
    }
    const session: RealtimeSession = {
      send(data) {
        if (error) throw error
        if (!data.length || data.length % 2)
          throw new ProviderError('invalid_input', '请发送非空的 PCM16 音频帧')
        ws.send(
          JSON.stringify({
            type: 'input_audio_buffer.append',
            audio: Buffer.from(data).toString('base64'),
          }),
        )
      },
      async receive() {
        if (error) throw error
        const next = queue.shift()
        if (next) {
          if (ws.isPaused && !queue.length) ws.resume()
          return next
        }
        return new Promise<Uint8Array>((resolve, reject) => waiters.push({ resolve, reject }))
      },
      close,
    }
    signal?.addEventListener('abort', close, { once: true })
    ws.on('error', () => finish(new ProviderError('unavailable', '实时语音连接失败')))
    ws.on('close', () => finish(new ProviderError('unavailable', '实时语音连接已断开')))
    ws.on('message', (raw) => {
      if (error) return
      try {
        const event = asJson(JSON.parse(raw.toString()))
        if (event.type === 'error') {
          const message = asJson(event.error).message
          return finish(
            new ProviderError(
              'unknown',
              typeof message === 'string' ? scrub(message, [key]) : '实时语音服务返回错误',
            ),
          )
        }
        if (event.type === 'session.created' && phase === 'connecting') {
          phase = 'updating'
          ws.send(
            JSON.stringify({
              type: 'session.update',
              session: {
                modalities: ['audio', 'text'],
                voice: options.voice ?? asJson(defaults.voice).default,
                instructions: options.instructions,
                input_audio_format: 'pcm',
                output_audio_format: 'pcm',
                turn_detection: asJson(defaults.turn_detection).default,
              },
            }),
          )
        } else if (event.type === 'session.updated' && phase === 'updating') {
          phase = 'ready'
          clearTimeout(timer)
          resolve(session)
        } else if (event.type === 'response.audio.delta' && typeof event.delta === 'string') {
          const bytes = Buffer.from(event.delta, 'base64')
          const waiter = waiters.shift()
          if (waiter) waiter.resolve(bytes)
          else {
            queue.push(bytes)
            // 消费端暂停读取时反压，避免长会话无限缓存。
            if (queue.length >= 128) ws.pause()
          }
        }
        options.onEvent?.(event)
      } catch {
        finish(new ProviderError('unknown', '实时语音事件处理失败'))
      }
    })
  })
}
