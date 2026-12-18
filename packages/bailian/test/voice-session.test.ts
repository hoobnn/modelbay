import { once } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WebSocket, WebSocketServer } from 'ws'
import { openTokenPlanVoiceSession } from '../src/node/voice-session'

// 只改连接的目标地址。用真实的 ws 客户端和回环服务验证鉴权头、帧类型、握手、双向音频及关闭。
const endpoint = vi.hoisted(() => ({ local: '', requested: '' }))
vi.mock('ws', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ws')>()
  return {
    ...actual,
    WebSocket: class extends actual.WebSocket {
      constructor(url: URL, options: import('ws').ClientOptions) {
        endpoint.requested = url.href
        super(endpoint.local, options)
      }
    },
  }
})

const env = {
  BAILIAN_TOKEN_PLAN_API_KEY: 'bailian-secret',
  QWEN_TOKEN_PLAN_API_KEY: 'qwen-secret',
  BAILIAN_API_KEY: 'other',
}
let server: WebSocketServer
beforeEach(async () => {
  const { WebSocketServer } = await import('ws')
  server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('missing port')
  endpoint.local = `ws://127.0.0.1:${addr.port}`
})
afterEach(async () => {
  for (const client of server.clients) client.terminate()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

async function handshake() {
  const [socket, request] = (await once(server, 'connection')) as [
    WebSocket,
    import('node:http').IncomingMessage,
  ]
  socket.send('{"type":"session.created"}')
  const [frame, binary] = (await once(socket, 'message')) as [Buffer, boolean]
  expect(binary).toBe(false)
  expect(JSON.parse(frame.toString())).toMatchObject({
    type: 'session.update',
    session: {
      voice: 'longanqian',
      input_audio_format: 'pcm',
      output_audio_format: 'pcm',
      turn_detection: { type: 'server_vad', threshold: 0.5, silence_duration_ms: 600 },
    },
  })
  socket.send('{"type":"session.updated"}')
  return { socket, auth: request.headers.authorization }
}

describe('Token Plan 实时语音', () => {
  it.each([
    ['bailian-plan', 'token-plan.cn-beijing.maas.aliyuncs.com', 'bailian-secret'],
    ['qwen-plan', 'token-plan.maas.qianwenaiapi.com', 'qwen-secret'],
  ] as const)(
    '用独立凭证建立 %s 会话，收发文本事件与 PCM 帧并支持中止',
    async (channel, host, key) => {
      const controller = new AbortController()
      const onEvent = vi.fn()
      const opening = openTokenPlanVoiceSession({
        channel,
        env,
        signal: controller.signal,
        onEvent,
      })
      const { socket, auth } = await handshake()
      const session = await opening
      expect(auth).toBe('Bearer ' + key)
      expect(endpoint.requested).toBe(
        `wss://${host}/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`,
      )
      expect(() => session.send(Uint8Array.of(1))).toThrow('PCM16')
      const sent = once(socket, 'message')
      session.send(Uint8Array.of(1, 2))
      const [frame, binary] = (await sent) as [Buffer, boolean]
      expect(binary).toBe(false)
      expect(JSON.parse(frame.toString())).toEqual({
        type: 'input_audio_buffer.append',
        audio: 'AQI=',
      })
      const pending = session.receive()
      socket.send('{"type":"response.audio_transcript.delta","delta":"你好"}')
      socket.send('{"type":"response.audio.delta","delta":"AwQ="}')
      await expect(pending).resolves.toEqual(Buffer.from([3, 4]))
      expect(onEvent).toHaveBeenCalledWith({
        type: 'response.audio_transcript.delta',
        delta: '你好',
      })
      const waiting = session.receive()
      controller.abort()
      await expect(waiting).rejects.toMatchObject({ code: 'cancelled' })
      expect(() => session.send(Uint8Array.of(0, 0))).toThrow('关闭')
      session.close()
    },
  )
  it('服务端错误脱敏，所有未完成的读取都能退出', async () => {
    const opening = openTokenPlanVoiceSession({ channel: 'qwen-plan', env })
    const { socket } = await handshake()
    const session = await opening
    const waiting = [session.receive(), session.receive()]
    socket.send('{"type":"error","error":{"message":"key qwen-secret rejected"}}')
    const failed = await Promise.allSettled(waiting)
    for (const outcome of failed)
      expect(outcome).toMatchObject({
        status: 'rejected',
        reason: { message: 'key <redacted> rejected' },
      })
    await expect(session.receive()).rejects.toThrow('rejected')
  })
  it('不使用其他渠道密钥，握手时可取消', async () => {
    const channel = 'bailian-plan'
    await expect(
      openTokenPlanVoiceSession({ channel, env: { QWEN_TOKEN_PLAN_API_KEY: 'wrong' } }),
    ).rejects.toMatchObject({ code: 'auth' })
    const abort = new AbortController()
    const opening = openTokenPlanVoiceSession({ channel, env, signal: abort.signal })
    await once(server, 'connection')
    abort.abort()
    await expect(opening).rejects.toMatchObject({ code: 'cancelled' })
    await expect(
      openTokenPlanVoiceSession({ channel, env, signal: abort.signal }),
    ).rejects.toMatchObject({ code: 'cancelled' })
  })
})
