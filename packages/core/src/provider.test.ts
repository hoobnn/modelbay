import { describe, expect, it } from 'vite-plus/test'
import { Capability, ProviderError, ProviderErrorCode } from './provider'

describe('ProviderError', () => {
  it('默认 retryable：限流 / 不可用 / 超时为可重试，其余不可', () => {
    expect(new ProviderError('rate_limit', 'x').retryable).toBe(true)
    expect(new ProviderError('unavailable', 'x').retryable).toBe(true)
    expect(new ProviderError('timeout', 'x').retryable).toBe(true)
    expect(new ProviderError('auth', 'x').retryable).toBe(false)
    expect(new ProviderError('invalid_input', 'x').retryable).toBe(false)
    expect(new ProviderError('unknown', 'x').retryable).toBe(false)
  })

  it('显式 retryable 覆盖默认值', () => {
    expect(new ProviderError('auth', 'x', { retryable: true }).retryable).toBe(true)
    expect(new ProviderError('rate_limit', 'x', { retryable: false }).retryable).toBe(false)
  })

  it('保留 code、message、name、cause 与 outcome', () => {
    const cause = new Error('orig')
    const err = new ProviderError('unknown', '出错了', { cause, outcome: 'unknown' })
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('ProviderError')
    expect(err.code).toBe('unknown')
    expect(err.message).toBe('出错了')
    expect(err.cause).toBe(cause)
    expect(err.outcome).toBe('unknown')
  })

  it('缺省 outcome 与 cause 时不设置', () => {
    const err = new ProviderError('auth', 'x')
    expect(err.outcome).toBeUndefined()
    expect(err.cause).toBeUndefined()
  })
})

describe('Capability 与 ProviderErrorCode 枚举', () => {
  it('Capability 有 9 种', () => {
    expect(Capability.options).toHaveLength(9)
    expect(Capability.safeParse('text.chat').success).toBe(true)
    expect(Capability.safeParse('bogus').success).toBe(false)
  })

  it('ProviderErrorCode 有 9 种', () => {
    expect(ProviderErrorCode.options).toHaveLength(9)
    expect(ProviderErrorCode.options).toContain('rate_limit')
    expect(ProviderErrorCode.safeParse('cancelled').success).toBe(true)
    expect(ProviderErrorCode.safeParse('bogus').success).toBe(false)
  })
})
