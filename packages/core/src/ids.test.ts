import { describe, expect, it } from 'vite-plus/test'
import {
  NAMESPACED_ID,
  NamespacedId,
  vendorOf,
  modelRef,
  parseModelRef,
  stripModelChannel,
} from './ids'

describe('NAMESPACED_ID 与 NamespacedId', () => {
  it('接受 vendor/name 全小写格式', () => {
    for (const id of ['example/mock', 'a/b', 'a-b/c.d', 'volc/ark', '123/abc.def']) {
      expect(NAMESPACED_ID.test(id)).toBe(true)
      expect(NamespacedId.safeParse(id).success).toBe(true)
    }
  })

  it('拒绝大写、缺段、多余斜杠和空白', () => {
    for (const id of [
      'Vendor/name',
      'vendor/',
      '/name',
      'vendor/name/sub',
      'no-slash',
      'vendor name',
      '',
    ]) {
      expect(NAMESPACED_ID.test(id)).toBe(false)
      expect(NamespacedId.safeParse(id).success).toBe(false)
    }
  })
})

describe('vendorOf', () => {
  it('vendorOf 取第一个斜杠前的厂商', () => {
    expect(vendorOf('example/mock')).toBe('example')
    expect(vendorOf('minimax/api:foo')).toBe('minimax')
    expect(vendorOf('volc/ark:doubao')).toBe('volc')
  })
})

describe('modelRef / parseModelRef', () => {
  it('套餐渠道和渠道内的版本标签分开解析', () => {
    const ref = modelRef('ark-plan', 'a:b')
    expect(ref).toBe('ark-plan:a:b')
    expect(parseModelRef(ref)).toEqual({ channel: 'ark-plan', model: 'a:b' })
    expect(stripModelChannel(ref, ['ark'])).toBe(ref)
    expect(stripModelChannel(ref, ['ark-plan'])).toBe('a:b')
  })

  it('不拆分裸 ID、空模型或没有渠道名的引用', () => {
    for (const ref of ['echo-chat', 'ark:', ':model']) expect(parseModelRef(ref)).toBeNull()
  })
})
