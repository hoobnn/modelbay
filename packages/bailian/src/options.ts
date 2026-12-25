/** 百炼专属参数的检查；声明之外的键不报错（宿主会混入画幅等通用键），由调用方按 `optionKeys` 取用。 */
import { optionsValidator, pickOptions } from '@modelbay/shared'

/** 专属参数不符合声明时返回 true；没有声明或 Schema 无法解析时不拦截。 */
export function optionsProblem(
  schema: Record<string, unknown> | undefined,
  value: Record<string, unknown>,
): boolean {
  if (!schema) return false
  try {
    return !optionsValidator(schema).safeParse(pickOptions(schema, value)).success
  } catch {
    return false
  }
}
