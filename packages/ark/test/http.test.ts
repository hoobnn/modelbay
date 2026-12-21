import { expect, it } from 'vite-plus/test'
import { request } from '../src/http'
import { fakeContext } from './helpers'

it('按 UTF-8 字节数检查请求体上限，超出时不发起提交', async () => {
  const { ctx, fetch } = fakeContext([{ ok: true }])
  const options = {
    ctx,
    url: 'https://example.test/x',
    method: 'POST' as const,
    headers: {},
    label: '方舟',
    messages: { cancelled: '已取消', network: '请求失败' },
    secrets: [],
    maxBodyBytes: 5,
  }
  expect(() => request({ ...options, body: '"你好"' })).toThrow('请求体超过')
  expect(fetch).not.toHaveBeenCalled()
  await expect(request({ ...options, body: '"好"' })).resolves.toEqual({ ok: true })
})
