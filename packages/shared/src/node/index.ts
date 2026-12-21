import { on, once } from 'node:events'
import type { RawData } from 'ws'
import { ProviderError, type ProviderSocket } from '@modelbay/core'

export { asrFrame, readAsrPayload, pcmSegments } from './asr'

/** 延迟加载可选依赖，图像处理和语音连接互不要求安装对方的依赖。 */
export async function loadSharp() {
  try {
    return (await import('sharp')).default
  } catch (cause) {
    throw new ProviderError('unavailable', '蒙版处理需要安装 sharp（Apache-2.0，Node 专属依赖）', {
      cause,
    })
  }
}

/** 语音识别、同传和实时对话共用二进制传输，协议编解码由调用方负责。 */
export async function connectWithWs(
  url: string,
  headers: Record<string, string>,
  label: string,
): Promise<ProviderSocket> {
  const { WebSocket } = await import('ws').catch((cause: unknown) => {
    throw new ProviderError(
      'unavailable',
      `${label}需要安装 ws（MIT，Node 专属依赖），或自行传入 socket 工厂`,
      { cause },
    )
  })
  const socket = new WebSocket(url, { headers })
  // 在等待握手前订阅，避免丢掉服务端紧随 open 发来的首帧。
  const frames = on(socket, 'message', { close: ['close'] })
  await once(socket, 'open')
  return {
    send: (data) => socket.send(data),
    async receive() {
      const frame = await frames.next()
      if (frame.done) return new Uint8Array()
      const data: RawData = frame.value[0]
      return Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data)
    },
    close: () => socket.close(),
  }
}
