import type { AdapterContext, ProviderSocket } from '@modelbay/core'

/** 优先使用本次调用或宿主指定的连接。只有未指定工厂时才加载可选的 Node 实现。 */
export async function connectSpeechSocket(
  ctx: Pick<AdapterContext, 'socket'>,
  url: string,
  headers: Record<string, string>,
  label: string,
  socket?: AdapterContext['socket'],
): Promise<ProviderSocket> {
  if (socket) return socket(url, headers)
  if (ctx.socket) return ctx.socket(url, headers)
  const { connectWithWs } = await import('./node')
  return connectWithWs(url, headers, label)
}
