import { ProviderError } from '@modelbay/core'
import { describe, expect, it, vi } from 'vite-plus/test'
import { fakeContext } from './adapter'
import { imageDataUrl } from '../src/assets'
import {
  asJson,
  isJson,
  readJson,
  readText,
  redact,
  retryableFor,
  send,
  transportError,
  withRetry,
} from '../src/http'

const messages = { cancelled: '已取消', network: '网络失败', timeout: '超时' }
const live = () => new AbortController().signal

describe('asJson / isJson', () => {
  it('只把普通对象当作 Json', () => {
    expect(isJson({ a: 1 })).toBe(true)
    expect(isJson([1, 2])).toBe(false)
    expect(isJson(null)).toBe(false)
    expect(asJson('x')).toEqual({})
    expect(asJson({ a: 1 })).toEqual({ a: 1 })
  })
})

describe('公共请求层的重试规则', () => {
  it('提交生成的 POST 无论什么错误都不可重试', () => {
    for (const code of ['rate_limit', 'unavailable', 'timeout', 'unknown'] as const)
      expect(retryableFor('POST', code)).toBe(false)
  })

  it('查询 GET 限流、不可用和超时可重试，其余不可重试', () => {
    expect(retryableFor('GET', 'rate_limit')).toBe(true)
    expect(retryableFor('GET', 'unavailable')).toBe(true)
    expect(retryableFor('GET', 'timeout')).toBe(true)
    expect(retryableFor('GET', 'auth')).toBe(false)
    expect(retryableFor('GET', 'invalid_input')).toBe(false)
    expect(retryableFor('DELETE', 'unavailable')).toBe(false)
  })

  it('withRetry 按方法覆盖平台错误的默认可重试标记', () => {
    const error = new ProviderError('unavailable', 'HTTP 503')
    expect(error.retryable).toBe(true)
    expect(withRetry(error, 'POST')).toMatchObject({ code: 'unavailable', retryable: false })
    expect(withRetry(error, 'POST', 400).outcome).toBeUndefined()
    expect(withRetry(error, 'GET')).toMatchObject({ code: 'unavailable', retryable: true })
  })

  it.each([408, 500, 502, 503, 504])('POST HTTP %i 保留受理未知，GET 不改变查询合同', (status) => {
    const error = new ProviderError('unavailable', 'gateway error')
    expect(withRetry(error, 'POST', status)).toMatchObject({ outcome: 'unknown', retryable: false })
    expect(withRetry(error, 'GET', status)).toMatchObject({ outcome: undefined, retryable: true })
  })

  it.each(['auth', 'quota', 'rate_limit', 'invalid_input', 'content_policy'] as const)(
    '明确业务拒绝 %s 不因 HTTP 503 被标记受理未知',
    (code) => {
      expect(withRetry(new ProviderError(code, 'rejected'), 'POST', 503)).toMatchObject({
        outcome: undefined,
        retryable: false,
      })
    },
  )

  it('网络失败：POST 提交结果未知不可重试，GET 可重试', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new TypeError('fetch failed')
    })
    const ctx = { fetch, signal: live() }
    await expect(
      send(ctx, 'https://x.test', { method: 'POST', body: '{}' }, messages),
    ).rejects.toMatchObject({ code: 'unavailable', message: '网络失败', retryable: false })
    await expect(send(ctx, 'https://x.test', { method: 'GET' }, messages)).rejects.toMatchObject({
      code: 'unavailable',
      retryable: true,
    })
  })

  it('请求超时：POST 不可重试，GET 可重试；未给超时文案时按网络失败处理', () => {
    const cause = new DOMException('timed out', 'TimeoutError')
    const ctx = { signal: live() }
    expect(transportError(ctx, 'POST', cause, messages)).toMatchObject({
      code: 'timeout',
      retryable: false,
    })
    expect(transportError(ctx, 'GET', cause, messages)).toMatchObject({
      code: 'timeout',
      retryable: true,
    })
    expect(
      transportError(ctx, 'GET', cause, { cancelled: '已取消', network: '网络失败' }),
    ).toMatchObject({ code: 'unavailable', retryable: true })
  })

  it('中止归为 cancelled 且不可重试，GET 也一样', () => {
    const ctx = { signal: AbortSignal.abort() }
    for (const method of ['GET', 'POST'] as const)
      expect(transportError(ctx, method, new Error('aborted'), messages)).toMatchObject({
        code: 'cancelled',
        message: '已取消',
        retryable: false,
      })
  })

  it('请求已发出后取消 POST 仍保留提交未知，GET 不标记提交未知', () => {
    const ctx = { signal: AbortSignal.abort() }
    expect(transportError(ctx, 'POST', new Error('aborted'), messages).outcome).toBe('unknown')
    expect(transportError(ctx, 'GET', new Error('aborted'), messages).outcome).toBeUndefined()
  })

  it('调用前已取消不发请求，也不记提交未知', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    await expect(
      send({ fetch, signal: AbortSignal.abort() }, 'https://x.test', { method: 'POST' }, messages),
    ).rejects.toMatchObject({ code: 'cancelled', outcome: undefined })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('完整的非 JSON 响应留给平台解释；响应体断流按传输失败处理', async () => {
    const ctx = { signal: live() }
    expect(await readJson(ctx, Response.json({ a: 1 }), 'GET', messages)).toEqual({ a: 1 })
    expect(await readText(ctx, new Response('plain'), 'GET', messages)).toBe('plain')
    expect(await readJson(ctx, new Response('<html>gateway</html>'), 'GET', messages)).toBeNull()
    expect(await readJson(ctx, Response.json({ id: 'r1' }), 'POST', messages)).toEqual({ id: 'r1' })
    for (const method of ['POST', 'GET'] as const) {
      const response = new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError('connection reset'))
          },
        }),
      )
      await expect(readJson(ctx, response, method, messages)).rejects.toMatchObject({
        code: 'unavailable',
        retryable: method === 'GET',
        outcome: method === 'POST' ? 'unknown' : undefined,
      })
    }
  })

  it('宿主超时中止 signal 时归为不可重试的 timeout', () => {
    const ctx = { signal: AbortSignal.abort(new DOMException('timed out', 'TimeoutError')) }
    expect(transportError(ctx, 'GET', new Error('aborted'), messages)).toMatchObject({
      code: 'timeout',
      retryable: false,
    })
  })

  it('透传 method / headers / body / signal 给宿主 fetch', async () => {
    const { ctx, fetch } = fakeContext([{ ok: true }])
    await send(
      ctx,
      'https://example.test/x',
      { method: 'POST', headers: { 'X-Test': '1' }, body: '{"a":1}' },
      messages,
    )
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://example.test/x')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({ 'X-Test': '1' })
    expect(init?.body).toBe('{"a":1}')
    expect(init?.signal).toBe(ctx.signal)
  })

  it('把 signal 传给 fetch，HTTP 错误状态原样返回给调用方解析', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('bad', { status: 502 }))
    const signal = live()
    const res = await send({ fetch, signal }, 'https://x.test', { method: 'GET' }, messages)
    expect(res.status).toBe(502)
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', signal })
    expect(fetch.mock.calls[0]?.[1]).not.toHaveProperty('body')
  })
})

describe('公共请求层的脱敏与素材', () => {
  it('长密钥先替换，可选清掉 Bearer 与 sk- 令牌', () => {
    expect(redact('abc abcdef', ['abc', 'abcdef', undefined, ''])).toBe('[redacted] [redacted]')
    expect(redact('Bearer xyz sk-123 ok', [], { mask: '[REDACTED]', tokens: true })).toBe(
      'Bearer [REDACTED] [REDACTED] ok',
    )
  })

  it('参考图编码成小写 MIME 的 data URL，并检查类型、格式和大小', async () => {
    const rule = {
      notImage: '不是图片',
      accept: (mime: string) => mime === 'image/png',
      badMime: '格式不对',
      maxBytes: 3,
      tooLarge: '太大或为空',
    }
    const file =
      (data: number[], mime = 'IMAGE/PNG') =>
      async () => ({
        data: new Uint8Array(data),
        mime,
      })
    const ref = { assetId: 'a', kind: 'image' as const }
    expect(await imageDataUrl(file([1, 2, 3]), ref, rule)).toBe('data:image/png;base64,AQID')
    await expect(
      imageDataUrl(file([1]), { assetId: 'a', kind: 'video' }, rule),
    ).rejects.toMatchObject({ code: 'invalid_input', message: '不是图片' })
    await expect(imageDataUrl(file([1], 'image/gif'), ref, rule)).rejects.toThrow('格式不对')
    await expect(imageDataUrl(file([1, 2, 3, 4]), ref, rule)).rejects.toThrow('太大或为空')
    await expect(imageDataUrl(file([]), ref, rule)).rejects.toThrow('太大或为空')
    expect(await imageDataUrl(file([]), ref, { ...rule, allowEmpty: true })).toBe(
      'data:image/png;base64,',
    )
  })
})
