import { describe, expect, it } from 'vite-plus/test'
import { ProviderError } from '@modelbay/core'
import {
  API_KEY_NAMES,
  apiKey,
  apiKeySecrets,
  baseUrl,
  DEFAULT_BASE_URL,
  remoteError,
  requestJson,
  requestMessages,
  scrub,
} from '../src/http'
import { fakeContext, fixture, fixtureReply } from './helpers'

it('scrub removes known secrets and generic tokens', () => {
  expect(scrub('key sk-abcdefgh is invalid', ['sk-abcdefgh'])).not.toContain('sk-abcdefgh')
  expect(scrub('Bearer sk-longtoken', [])).toBe('Bearer <redacted>')
})
describe('apiKey / baseUrl / requestMessages', () => {
  it('apiKey throws auth when missing', () => {
    expect(() => apiKey(fakeContext([], { secrets: {} }).ctx)).toThrow(ProviderError)
    try {
      apiKey(fakeContext([], { secrets: { BAILIAN_API_KEY: '' } }).ctx)
      throw new Error('expected auth error')
    } catch (error) {
      expect(error).toMatchObject({ code: 'auth' })
    }
  })
  it('accepts the canonical BAILIAN_API_KEY and the DASHSCOPE_API_KEY alias', () => {
    expect(API_KEY_NAMES).toEqual(['BAILIAN_API_KEY', 'DASHSCOPE_API_KEY'])
    expect(apiKey(fakeContext([], { secrets: { BAILIAN_API_KEY: 'canonical' } }).ctx)).toBe(
      'canonical',
    )
    expect(apiKey(fakeContext([], { secrets: { DASHSCOPE_API_KEY: 'alias' } }).ctx)).toBe('alias')
    expect(
      apiKey(
        fakeContext([], { secrets: { BAILIAN_API_KEY: 'first', DASHSCOPE_API_KEY: 'second' } }).ctx,
      ),
    ).toBe('first')
    expect(
      apiKeySecrets(
        fakeContext([], { secrets: { BAILIAN_API_KEY: 'a', DASHSCOPE_API_KEY: 'b' } }).ctx,
      ),
    ).toEqual(['a', 'b'])
  })
  it('baseUrl override (canonical and alias)', () => {
    expect(baseUrl(fakeContext().ctx)).toBe(DEFAULT_BASE_URL)
    expect(baseUrl(fakeContext([], { secrets: { BAILIAN_BASE_URL: 'https://intl' } }).ctx)).toBe(
      'https://intl',
    )
    expect(baseUrl(fakeContext([], { secrets: { DASHSCOPE_BASE_URL: 'https://alias' } }).ctx)).toBe(
      'https://alias',
    )
  })
  it('baseUrl ignores an override that is not an http(s) address', () => {
    const ctx = fakeContext([], { secrets: { BAILIAN_BASE_URL: 'sk-test' } }).ctx
    expect(baseUrl(ctx)).toBe(DEFAULT_BASE_URL)
  })
  it('requestMessages differ for GET and POST', () => {
    expect(requestMessages('GET').network).not.toBe(requestMessages('POST').network)
  })
})

describe('remoteError mapping', () => {
  const ctx = fakeContext().ctx
  const cases: Array<[number, Record<string, unknown>, string]> = [
    [401, { error: { code: 'InvalidApiKey', message: 'bad' } }, 'auth'],
    [200, { code: 'Arrearage', message: 'no balance' }, 'quota'],
    [200, { code: 'ContentFilter', message: 'blocked' }, 'content_policy'],
    [429, { code: 'Throttling', message: 'slow down' }, 'rate_limit'],
    [408, { message: 'timeout' }, 'timeout'],
    [503, { message: 'down' }, 'unavailable'],
    [400, { code: 'InvalidParameter', message: 'bad' }, 'invalid_input'],
    [200, { message: 'weird' }, 'unknown'],
  ]
  it.each(cases)('maps %i %j to %s', (status, body, code) => {
    expect(remoteError(status, body, ctx).code).toBe(code)
  })
  it('keeps the raw upstream code/message in cause and scrubs secrets', () => {
    const error = remoteError(
      401,
      { error: { code: 'InvalidApiKey', message: 'key <redacted>' } },
      ctx,
    )
    expect(error.cause).toMatchObject({ status: 401, code: 'InvalidApiKey' })
    expect(error.message).not.toContain('sk-')
  })
})

describe('requestJson (recorded fixtures)', () => {
  it('constructs the recorded POST request and parses a success response', async () => {
    const f = fixture('chat-success')
    const { ctx, calls } = fakeContext([f.response.body])
    const data = await requestJson(ctx, '/compatible-mode/v1/chat/completions', f.request.body)
    expect(calls()[0]?.url).toBe(f.request.url)
    expect(calls()[0]?.method).toBe('POST')
    expect(calls()[0]?.body).toEqual(f.request.body)
    expect(calls()[0]?.headers).toMatchObject({
      Authorization: 'Bearer <redacted>',
      'Content-Type': 'application/json',
    })
    expect(data).toEqual(f.response.body)
  })

  it('adds X-DashScope-Async and OssResourceResolve headers', async () => {
    const f = fixture('portrait')
    const { ctx, calls } = fakeContext([f.response.body])
    await requestJson(ctx, '/api/v1/services/aigc/image2video/video-synthesis', f.request.body, {
      asyncTask: true,
      oss: true,
    })
    expect(calls()[0]?.headers).toMatchObject({
      'X-DashScope-Async': 'enable',
      'X-DashScope-OssResourceResolve': 'enable',
    })
  })

  it('maps HTTP errors with retry semantics', async () => {
    const f = fixture('http-error')
    const { ctx } = fakeContext([fixtureReply(f)])
    await expect(requestJson(ctx, '/api/v1/tasks/bad')).rejects.toMatchObject({
      code: 'auth',
      retryable: false,
    })
  })

  it('maps business errors embedded in a 200 body', async () => {
    const { ctx } = fakeContext([{ code: 'InvalidParameter', message: 'bad input' }])
    await expect(requestJson(ctx, '/x', {})).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('rejects invalid JSON and empty responses', async () => {
    const a = fakeContext([new Response('not-json')])
    await expect(requestJson(a.ctx, '/x')).rejects.toMatchObject({ code: 'unknown' })
    const b = fakeContext([{}])
    await expect(requestJson(b.ctx, '/x')).rejects.toMatchObject({ code: 'unknown' })
  })

  it('GET is retryable on a 503', async () => {
    const { ctx } = fakeContext([Response.json({ message: 'down' }, { status: 503 })])
    await expect(requestJson(ctx, '/api/v1/tasks/x')).rejects.toMatchObject({
      code: 'unavailable',
      retryable: true,
    })
  })
})

describe('百炼面向用户的错误文案', () => {
  it('缺密钥提示 DASHSCOPE_API_KEY', async () => {
    const { apiKey } = await import('../src/http')
    expect(() => apiKey({ secret: () => undefined } as never)).toThrow('请配置 DASHSCOPE_API_KEY')
  })

  it('提交状态未知时提示先恢复查询、勿重新生成', async () => {
    const { requestMessages } = await import('../src/http')
    expect(requestMessages('POST')).toEqual({
      cancelled: '百炼提交状态未知；请先恢复查询，勿重新生成',
      network: '百炼提交状态未知；请先恢复查询，勿重新生成',
      timeout: '百炼提交状态未知；请先恢复查询，勿重新生成',
    })
    expect(requestMessages('GET').network).toBe('百炼请求中断或网络不可用')
  })
})

describe('百炼响应异常的中文文案', () => {
  it.each(['{}', 'not-json'])(
    '提交结果无法解析时保留未知状态，查询不标为未决提交 (%s)',
    async (body) => {
      const { ctx, calls } = fakeContext([new Response(body), new Response(body)])
      await expect(requestJson(ctx, '/submit', {})).rejects.toMatchObject({
        outcome: 'unknown',
        retryable: false,
      })
      await expect(requestJson(ctx, '/query')).rejects.not.toHaveProperty('outcome', 'unknown')
      expect(calls()).toHaveLength(2)
    },
  )
  it('无效 JSON 与空响应都提示勿自动重新提交或说明原因', async () => {
    const a = fakeContext([new Response('not-json')])
    await expect(requestJson(a.ctx, '/x')).rejects.toMatchObject({
      message: '百炼返回无效 JSON；请勿自动重新提交生成任务',
    })
    const b = fakeContext([{}])
    await expect(requestJson(b.ctx, '/x')).rejects.toMatchObject({ message: '百炼返回空响应' })
  })
})
