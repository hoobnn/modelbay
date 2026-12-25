import type { ModelDeclaration } from '@modelbay/core'
import { describe, expect, it } from 'vite-plus/test'
import { optionDefault, optionKeys, optionsValidator, validateOptions } from '../src/options'

const optionsSchema = {
  type: 'object',
  properties: { quality: { type: 'string', enum: ['low', 'high'], default: 'low' } },
}
const model = { title: '测试模型', optionsSchema } as unknown as ModelDeclaration

describe('模型专属参数', () => {
  it('取值不符合声明时指出字段，声明外的键不在这里报错', () => {
    expect(() => validateOptions(model, { quality: 'high', other: 1 })).not.toThrow()
    expect(() => validateOptions(model, { quality: 'max' })).toThrow('测试模型 参数无效：quality')
    expect(() => validateOptions(undefined, { quality: 'max' })).not.toThrow()
  })

  it('读取声明里的参数名和默认值', () => {
    expect(optionKeys(optionsSchema)).toEqual(['quality'])
    expect(optionKeys(undefined)).toEqual([])
    expect(optionDefault(model, 'quality')).toBe('low')
  })

  it('同一份声明只编译一次', () => {
    expect(optionsValidator(optionsSchema)).toBe(optionsValidator(optionsSchema))
  })
})
