import { vi } from 'vite-plus/test'
import {
  assetContext,
  fixtureReader,
  fakeContext as recordedContext,
  type Reply,
} from '../../shared/test/adapter'
export { fixtureReply, type Reply } from '../../shared/test/adapter'

export const fixture = fixtureReader(import.meta.url)
export const fakeContext = assetContext('MINIMAX_API_KEY', 'audio/mpeg')

interface HostOptions {
  secret?: string
  settings?: Record<string, unknown>
  mime?: string
  width?: number
  height?: number
  duration?: number
}

/**
 * 模拟宿主：透传 `settings`（region / voice）与带媒体元数据的 `files.read`，
 * 没有 `assets`。回复队列用完再请求会报错。
 */
export function hostContext(replies: Reply[] = [], opts: HostOptions = {}) {
  return recordedContext(replies, {
    secret: { MINIMAX_API_KEY: opts.secret ?? 'test-key' },
    settings: { region: 'cn', voice: 'male-qn-qingse', ...opts.settings },
    files: {
      read: vi.fn(async () => ({
        data: new Uint8Array([1, 2, 3]),
        mime: opts.mime ?? 'image/png',
        width: opts.width ?? 1024,
        height: opts.height ?? 1024,
        duration: opts.duration,
      })),
    },
  })
}
