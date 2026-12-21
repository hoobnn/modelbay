import { once } from 'node:events'
import { expect, it } from 'vite-plus/test'
import { WebSocketServer } from 'ws'
import { connectWithWs } from '../src/node'

it('对端断开时读完队列，唤醒所有待读取，后续读取也能结束', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  try {
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw new Error('missing port')
    server.on('connection', (peer, req) => {
      peer.send(req.headers['x-request-id'] ?? '')
      peer.on('message', (frame) => {
        peer.send(frame)
        peer.close()
      })
    })
    const socket = await connectWithWs(
      `ws://127.0.0.1:${addr.port}`,
      { 'X-Request-Id': 'test' },
      '测试',
    )
    expect(new TextDecoder().decode(await socket.receive())).toBe('test')
    const pending = [socket.receive(), socket.receive(), socket.receive()]
    socket.send(Uint8Array.of(1, 2))
    expect(await Promise.all(pending)).toEqual([
      Uint8Array.of(1, 2),
      new Uint8Array(),
      new Uint8Array(),
    ])
    expect(await socket.receive()).toHaveLength(0)
  } finally {
    for (const client of server.clients) client.terminate()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
