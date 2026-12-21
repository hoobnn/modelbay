import { describe, expect, it } from 'vite-plus/test'
import { ProviderError, type ProviderErrorCode } from '@modelbay/core'
import {
  apiKey,
  baseUrl,
  CN_BASE_URL,
  errorCode,
  GLOBAL_BASE_URL,
  readJson,
  requestJson,
  requestMessages,
  scrub,
} from '../src/http'
import { fakeContext, fixture, fixtureReply } from './helpers'

describe('MiniMax 请求与响应', () => {
  it('scrub removes known keys and generic tokens', () => {
    expect(scrub('sk-abcdefgh failed', ['sk-abcdefgh'])).not.toContain('sk-abcdefgh')
    expect(scrub('Bearer sk-abcdefgh', [])).toBe('Bearer <redacted>')
  })
  it('requestMessages differ by method', () => {
    expect(requestMessages('GET').network).not.toBe(requestMessages('POST').network)
  })
  it('readJson', async () => {
    const messages = requestMessages('GET')
    const ctx = fakeContext().ctx
    expect(await readJson(ctx, new Response('{"a":1}'), 'GET', messages)).toEqual({ a: 1 })
    expect(await readJson(ctx, new Response('bad'), 'GET', messages)).toBeNull()
  })
})

describe('apiKey / baseUrl / errorCode', () => {
  it('apiKey throws auth when missing', () => {
    expect(() => apiKey(fakeContext([], { secrets: {} }).ctx)).toThrow(ProviderError)
  })
  it('baseUrl cn / global / override', () => {
    expect(baseUrl(fakeContext().ctx)).toBe(CN_BASE_URL)
    expect(
      baseUrl(fakeContext([], { secrets: { MINIMAX_API_KEY: 'k', MINIMAX_REGION: 'global' } }).ctx),
    ).toBe(GLOBAL_BASE_URL)
    expect(
      baseUrl(
        fakeContext([], { secrets: { MINIMAX_API_KEY: 'k', MINIMAX_BASE_URL: 'https://proxy' } })
          .ctx,
      ),
    ).toBe('https://proxy')
  })
  it('宿主给了 settings.region 时忽略 MINIMAX_BASE_URL 覆盖', () => {
    const { ctx } = fakeContext([], {
      secrets: { MINIMAX_API_KEY: 'k', MINIMAX_BASE_URL: 'https://proxy' },
    })
    expect(baseUrl({ ...ctx, settings: { region: 'global' } })).toBe(GLOBAL_BASE_URL)
  })
  it('maps MiniMax codes', () => {
    const cases: Array<[string | number, ProviderErrorCode]> = [
      [410, 'unavailable'],
      [401, 'auth'],
      [1004, 'auth'],
      [1008, 'quota'],
      [1002, 'rate_limit'],
      [1026, 'content_policy'],
      [1001, 'timeout'],
      [1000, 'unavailable'],
      [2013, 'invalid_input'],
      ['auth_failed', 'auth'],
      ['weird', 'unknown'],
    ]
    for (const [code, expected] of cases) expect(errorCode(code)).toBe(expected)
  })
})

describe('requestJson (recorded fixtures)', () => {
  it('builds the recorded chat request and parses base_resp success', async () => {
    const f = fixture('chat-success')
    const { ctx, calls } = fakeContext([f.response.body])
    const data = await requestJson(ctx, '/v1/chat/completions', f.request.body)
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.method).toBe('POST')
    expect(calls()[0]?.headers).toMatchObject({
      Authorization: 'Bearer <redacted>',
      'Content-Type': 'application/json',
    })
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect(data).toEqual(f.response.body)
  })
  it('omits Content-Type for FormData uploads', async () => {
    const { ctx, calls } = fakeContext([{ base_resp: { status_code: 0 }, file: { file_id: 1 } }])
    const form = new FormData()
    form.set('purpose', 'voice_clone')
    await requestJson(ctx, '/v1/files/upload', form)
    expect(calls()[0]?.rawBody).toBeInstanceOf(FormData)
    expect(calls()[0]?.headers?.['Content-Type']).toBeUndefined()
  })
  it('maps business errors in a 200 body', async () => {
    const f = fixture('business-error')
    const { ctx } = fakeContext([fixtureReply(f)])
    await expect(requestJson(ctx, '/v1/models')).rejects.toMatchObject({ code: 'auth' })
  })
  it('maps HTTP errors with GET retry semantics', async () => {
    const f = fixture('http-error')
    const { ctx } = fakeContext([fixtureReply(f)])
    await expect(requestJson(ctx, '/v1/models')).rejects.toMatchObject({
      code: 'rate_limit',
      retryable: true,
    })
  })
  it('rejects invalid JSON / array responses', async () => {
    const a = fakeContext([new Response('not-json')])
    await expect(requestJson(a.ctx, '/x')).rejects.toMatchObject({ code: 'unknown' })
    const b = fakeContext([new Response('[1,2]')])
    await expect(requestJson(b.ctx, '/x')).rejects.toMatchObject({ code: 'unknown' })
  })
  it('builds a query string for list endpoints', async () => {
    const f = fixture('list-tasks')
    const { ctx, calls } = fakeContext([f.response.body])
    await requestJson(ctx, '/v2/query/video_generation', undefined, {
      method: 'GET',
      query: { page_num: 1, page_size: 20, 'filter.status': undefined },
    })
    expect(calls()[0]?.url).toBe(f.request.url)
  })
})

describe('int64 file_id', () => {
  it('数字串按 JSON 数字写出，前导 0 规范掉', async () => {
    const { stringifyBody } = await import('../src/http')
    const text = stringifyBody({
      file_id: '00042',
      clone_prompt: { prompt_audio: '9007199254740993' },
    })
    expect(text).toBe('{"file_id":42,"clone_prompt":{"prompt_audio":9007199254740993}}')
    expect(() => JSON.parse(text)).not.toThrow()
  })
})
