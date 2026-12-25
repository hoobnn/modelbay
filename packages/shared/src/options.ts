/**
 * 模型专属参数（`optionsSchema`，JSON Schema）的运行期检查。
 *
 * 与 MCP / 宿主表单读的是同一份声明，类型或取值不对就在联网前拒绝。
 * 声明是启动后不变的数据，编译好的校验器按 schema 对象缓存；
 * 调用方每次传入的 schema（如结构化输出）不走这里。
 */
import { ProviderError, type ModelDeclaration } from '@modelbay/core'
import { z } from 'zod'
import { asJson, type Json } from './http'

type Schema = Record<string, unknown>

const compiled = new WeakMap<Schema, z.ZodType>()

/** 编译声明里的 JSON Schema；同一个 schema 对象只编译一次。 */
export function optionsValidator(schema: Schema): z.ZodType {
  let validator = compiled.get(schema)
  if (!validator) {
    validator = z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0])
    compiled.set(schema, validator)
  }
  return validator
}

/** 声明里列出的专属参数名。 */
export function optionKeys(schema: Schema | undefined): string[] {
  return Object.keys(asJson(schema?.properties))
}

/** 只留下声明里列出的键。 */
export function pickOptions(schema: Schema | undefined, value: Json): Json {
  const keys = new Set(optionKeys(schema))
  return Object.fromEntries(Object.entries(value).filter(([key]) => keys.has(key)))
}

/** 只检查声明里列出的键；声明外的键由调用方的白名单处理。 */
export function validateOptions(model: ModelDeclaration | undefined, extra: Json): void {
  const schema = model?.optionsSchema
  if (!schema) return
  const result = optionsValidator(schema).safeParse(pickOptions(schema, extra))
  if (!result.success)
    throw new ProviderError(
      'invalid_input',
      `${model.title} 参数无效：${result.error.issues.map((i) => i.path.join('.')).join('、')}`,
    )
}

/** Use declaration defaults only for fields that the transport must materialize. */
export function optionDefault(model: ModelDeclaration | undefined, key: string): unknown {
  return asJson(asJson(model?.optionsSchema?.properties)[key]).default
}
