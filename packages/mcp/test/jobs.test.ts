import { getEventListeners } from 'node:events'
import { readdirSync } from 'node:fs'
import { testDirectory } from '../../../test/temp'
import { fakeAdapter, fakeContext } from './fixtures'
import type { ProviderOutput } from 'modelbay'
import { describe, expect, it, vi } from 'vite-plus/test'
import { deliver, pollUntil } from '../src/jobs'

describe('deliver', () => {
  it('适配器给同名文件时也不互相覆盖，多次调用同样如此', async () => {
    const dir = testDirectory()
    const context = fakeContext()
    const image = (byte: number): ProviderOutput => ({
      type: 'file',
      kind: 'image',
      name: 'bailian.png',
      mime: 'image/png',
      data: Uint8Array.from([byte]),
    })
    const first = (await deliver([image(1), image(2)], dir, 'generate_image', context)) as Array<{
      path: string
    }>
    const second = (await deliver([image(3)], dir, 'generate_image', context)) as Array<{
      path: string
    }>
    const paths = [...first, ...second].map((item) => item.path)
    expect(new Set(paths).size).toBe(3)
    expect(readdirSync(dir)).toHaveLength(3)
    for (const path of paths) expect(path).toMatch(/[/\\]bailian-.+\.png$/)
  })
})

describe('pollUntil', () => {
  it('轮询间隔正常结束后不残留 abort 监听器', async () => {
    const context = fakeContext()
    let calls = 0
    const { adapter } = fakeAdapter({
      poll: async () =>
        ++calls < 3 ? { state: 'pending', pollAfterMs: 1 } : { state: 'succeeded', outputs: [] },
    })
    expect((await pollUntil(adapter, 'job', context, 5)).state).toBe('succeeded')
    expect(getEventListeners(context.signal, 'abort')).toHaveLength(0)
  })

  it.each([0, 0.005])('等待 %s 秒不足下一轮时只查一次，保留最近进度', async (wait) => {
    const pending = { state: 'pending' as const, pollAfterMs: 100, progress: 0.5 }
    const poll = vi.fn(async () => pending)
    const { adapter } = fakeAdapter({ poll })
    expect(await pollUntil(adapter, 'job', fakeContext(), wait)).toEqual(pending)
    expect(poll).toHaveBeenCalledTimes(1)
  })
})
