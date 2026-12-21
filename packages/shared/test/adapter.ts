/** 平台测试共用的录制请求和假宿主，夹具路径相对各自的测试文件解析。 */
import { readFileSync } from 'node:fs'
import type { AdapterContext } from '@modelbay/core'
import { vi } from 'vite-plus/test'

type Json = Record<string, unknown>
type Secrets = Record<string, string | undefined>
export type Reply = Response | Error | Json

interface Fixture<Body> {
  request: { method: string; url: string; headers: Record<string, string>; body?: Json }
  response: { status: number; headers?: Record<string, string>; body: Body; text?: string }
}

export function fixtureReader<Body = Json>(base: string) {
  return (name: string): Fixture<Body> =>
    JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, base), 'utf8'))
}

export function fixtureReply({ response }: Fixture<unknown>): Response {
  const { status, headers, text, body } = response
  return text === undefined
    ? Response.json(body, { status, headers })
    : new Response(text, { status, headers })
}

export function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status })
}

type HostOptions = Pick<AdapterContext, 'assets' | 'files' | 'settings'> & {
  secret?: string | Secrets
  signal?: AbortSignal
}

export function fakeContext(replies: unknown[] = [], opts: HostOptions = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    if (!replies.length) throw new Error('Unexpected fetch')
    const next = replies.shift()
    if (next instanceof Error) throw next
    return next instanceof Response ? next : Response.json(next)
  })
  const { secret = 'test-secret', signal = new AbortController().signal, ...host } = opts
  const ctx: AdapterContext = {
    ...host,
    fetch,
    signal,
    secret: (name) => (typeof secret === 'string' ? secret : secret[name]),
    log: vi.fn(),
  }
  const calls = () =>
    fetch.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: init?.method,
      headers: init?.headers as Record<string, string> | undefined,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      rawBody: init?.body,
    }))
  const body = (index = 0) => JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
  return { ctx, fetch, calls, body }
}

export interface FakeOptions {
  secrets?: Secrets
  mime?: string
  data?: Uint8Array
  signal?: AbortSignal
  settings?: Json
  files?: { width?: number; height?: number; duration?: number }
}

/** 各平台只指定默认凭据名和素材类型。注入 files 时附带媒体元数据。 */
export function assetContext(key: string, defaultMime: string) {
  return (replies: Reply[] = [], opts: FakeOptions = {}) => {
    const load = async () => ({
      data: opts.data ?? new Uint8Array([1, 2, 3]),
      mime: opts.mime ?? defaultMime,
    })
    return fakeContext(replies, {
      secret: opts.secrets ?? { [key]: '<redacted>' },
      signal: opts.signal,
      settings: opts.settings,
      assets: { load: vi.fn(load) },
      ...(opts.files
        ? { files: { read: vi.fn(async () => ({ ...(await load()), ...opts.files })) } }
        : {}),
    })
  }
}
