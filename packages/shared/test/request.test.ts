import { describe, expect, it } from 'vite-plus/test'
import type { TransportMessages } from '../src/http'
import { defaultClassify, httpError, redactSecrets, request } from '../src/request'
import { fakeContext, jsonResponse } from './adapter'

const messages: TransportMessages = {
  cancelled: '请求已取消',
  network: '网络请求失败；提交结果可能未知，不会自动重新提交',
  timeout: '请求超时',
}

describe('redactSecrets', () => {
  it('长密钥优先替换，Bearer 与 sk- 也脱敏', () => {
    const out = redactSecrets('Bearer sk-super-secret-123 与 sk-short 都出现', [
      'sk-super-secret-123',
      'sk-short',
    ])
    expect(out).toContain('[redacted]')
    expect(out).not.toContain('sk-super-secret-123')
    expect(out).not.toContain('sk-short')
  })
})

describe('defaultClassify', () => {
  it('把 HTTP 状态与关键字映射到归一化错误码', () => {
    expect(defaultClassify(401, 'unauthorized')).toBe('auth')
    expect(defaultClassify(403, 'forbidden')).toBe('auth')
    expect(defaultClassify(402, 'balance')).toBe('quota')
    expect(defaultClassify(429, 'ratelimit')).toBe('rate_limit')
    expect(defaultClassify(408, 'timeout')).toBe('timeout')
    expect(defaultClassify(504, 'gateway')).toBe('timeout')
    expect(defaultClassify(503, 'serveroverloaded')).toBe('unavailable')
    expect(defaultClassify(400, 'invalidparameter')).toBe('invalid_input')
    expect(defaultClassify(200, 'content_policy')).toBe('content_policy')
    expect(defaultClassify(200, 'nothing')).toBe('unknown')
  })
})

describe('httpError', () => {
  it('上游原始码/信息脱敏后放进 cause', () => {
    const error = httpError({
      label: '火山方舟',
      status: 429,
      body: { error: { code: 'RateLimit', message: 'key sk-secret-abc 触发限流' } },
      method: 'POST',
      secrets: ['sk-secret-abc'],
    })
    expect(error.code).toBe('rate_limit')
    expect(error.message).not.toContain('sk-secret-abc')
    expect(error.cause).toMatchObject({ status: 429, code: 'RateLimit' })
    expect(String((error.cause as { message: string }).message)).not.toContain('sk-secret-abc')
  })

  it('支持平台自定义分类', () => {
    const error = httpError({
      label: 'OpenAI',
      status: 400,
      body: { error: { code: 'insufficient_quota' } },
      method: 'POST',
      secrets: [],
      classify: (_status, code) => (code.includes('quota') ? 'quota' : undefined),
    })
    expect(error.code).toBe('quota')
  })
})

describe('request', () => {
  it('成功响应返回解析后的对象', async () => {
    const { ctx } = fakeContext([{ data: [1, 2] }])
    expect(
      await request({
        ctx,
        url: 'https://example.test/x',
        method: 'GET',
        headers: {},
        label: '测试',
        messages,
        secrets: [],
      }),
    ).toEqual({ data: [1, 2] })
  })

  it('GET 遇到 429 会重试并在恢复后成功', async () => {
    const { ctx, fetch } = fakeContext([
      jsonResponse({ error: { code: 'rate_limit' } }, 429),
      { ok: true },
    ])
    const result = await request({
      ctx,
      url: 'https://example.test/x',
      method: 'GET',
      headers: {},
      label: '测试',
      messages,
      secrets: [],
    })
    expect(result).toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('401 / 429 / 5xx 分别映射为 auth / rate_limit / unavailable', async () => {
    for (const [status, code] of [
      [401, 'auth'],
      [429, 'rate_limit'],
      [503, 'unavailable'],
    ] as const) {
      const { ctx } = fakeContext([jsonResponse({ error: { message: '失败' } }, status)])
      await expect(
        request({
          ctx,
          url: 'https://example.test/x',
          method: 'POST',
          headers: {},
          body: '{}',
          label: '测试',
          messages,
          secrets: [],
          retries: 0,
        }),
      ).rejects.toMatchObject({ code })
    }
  })

  it('POST 提交失败不重试', async () => {
    const { ctx, fetch } = fakeContext([
      jsonResponse({ error: { message: '限流' } }, 429),
      { ok: true },
    ])
    await expect(
      request({
        ctx,
        url: 'https://example.test/x',
        method: 'POST',
        headers: {},
        body: '{}',
        label: '测试',
        messages,
        secrets: [],
      }),
    ).rejects.toMatchObject({ code: 'rate_limit' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('toleratedStatuses 让业务失败状态交给轮询逻辑', async () => {
    const { ctx } = fakeContext([
      { status: 'failed', error: { code: 'InternalError', message: '生成失败' } },
    ])
    const result = await request({
      ctx,
      url: 'https://example.test/x',
      method: 'GET',
      headers: {},
      label: '测试',
      messages,
      secrets: [],
      toleratedStatuses: ['failed'],
    })
    expect(result.status).toBe('failed')
  })

  it('成功但响应体不是 JSON 时抛 unknown', async () => {
    const { ctx } = fakeContext([new Response('oops')])
    await expect(
      request({
        ctx,
        url: 'https://example.test/x',
        method: 'GET',
        headers: {},
        label: '测试',
        messages,
        secrets: [],
      }),
    ).rejects.toMatchObject({ code: 'unknown' })
  })
})
