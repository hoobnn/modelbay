import { describe, expect, it, vi } from 'vite-plus/test'
import { AssetKind, UrlAssetSource } from './assets'

it('AssetKind 只接受四类资产', () => {
  for (const kind of ['image', 'video', 'audio', 'file']) {
    expect(AssetKind.safeParse(kind).success).toBe(true)
  }
  expect(AssetKind.safeParse('text').success).toBe(false)
})

describe('UrlAssetSource', () => {
  it('从注入的 fetch 读取字节、mime 与 url', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const spy = vi.fn(async () => new Response(bytes, { headers: { 'content-type': 'image/png' } }))
    const source = new UrlAssetSource(spy as unknown as typeof fetch)
    const loaded = await source.load('https://x/a.png')
    expect(spy).toHaveBeenCalledWith('https://x/a.png')
    expect(loaded.data).toEqual(bytes)
    expect(loaded.mime).toBe('image/png')
    expect(loaded.url).toBe('https://x/a.png')
  })

  it('没有 content-type 时用默认 mime', async () => {
    const spy = vi.fn(async () => new Response(new Uint8Array([9])))
    const source = new UrlAssetSource(spy as unknown as typeof fetch)
    const loaded = await source.load('https://x/bin')
    expect(loaded.mime).toBe('application/octet-stream')
  })

  it('响应不 ok 时抛 unavailable', async () => {
    const spy = vi.fn(async () => new Response('', { status: 404 }))
    const source = new UrlAssetSource(spy as unknown as typeof fetch)
    await expect(source.load('https://x/missing')).rejects.toMatchObject({
      code: 'unavailable',
      message: expect.stringContaining('HTTP 404'),
    })
  })
})
