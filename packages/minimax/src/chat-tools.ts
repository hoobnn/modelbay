/** Chat Completions 的函数工具由宿主执行，适配器只转换声明、调用和对话历史。 */
import {
  ProviderError,
  type CapabilityInput,
  type ChatTool,
  type ModelDeclaration,
} from '@modelbay/core'
import { asJson, isJson, type Json } from './http'

export function chatTools(
  input: CapabilityInput<'text.chat'>,
  spec?: ModelDeclaration,
): ChatTool[] {
  // 只有部分模型支持 tool_choice，其他模型会忽略它。禁用时统一省略工具，强制调用按声明放行。
  if (input.toolChoice === 'required') {
    if (!spec?.limits?.chat?.requiredToolChoice)
      throw new ProviderError('invalid_input', '当前 MiniMax 模型不支持强制调用工具')
    if (!input.tools?.length)
      throw new ProviderError('invalid_input', '强制调用工具时至少需要一个工具')
  }
  const tools = input.toolChoice === 'none' ? [] : (input.tools ?? [])
  if (
    !spec?.features?.includes('tools') &&
    (tools.length || input.messages.some((m) => m.role === 'tool' || m.toolCalls?.length))
  )
    throw new ProviderError('invalid_input', '当前 MiniMax 模型未声明工具调用能力')
  if (
    !Array.isArray(tools) ||
    tools.some(
      (tool) => typeof tool?.name !== 'string' || !tool.name.trim() || !isJson(tool.parameters),
    ) ||
    new Set(tools.map((tool) => tool.name)).size !== tools.length
  )
    throw new ProviderError('invalid_input', 'MiniMax 工具需要唯一的名称和参数 Schema')
  for (const message of input.messages) {
    if (
      message.role === 'tool' &&
      (typeof message.toolCallId !== 'string' ||
        !message.toolCallId.trim() ||
        typeof message.content !== 'string')
    )
      throw new ProviderError('invalid_input', 'MiniMax 工具结果需要 toolCallId 和文本内容')
  }
  return tools
}

function invalidResponse(): never {
  throw new ProviderError('unknown', 'MiniMax 返回的工具调用不完整或无效', { retryable: false })
}

/** SDK 会为缺失的 ID 自动补值，先核对原始调用与结束原因，防止工具结果关联错误。 */
export function validateToolCalls(choice: Json, tools: ChatTool[]): void {
  const raw = asJson(choice.message).tool_calls
  if (choice.finish_reason !== 'tool_calls') {
    if (Array.isArray(raw) && raw.length) invalidResponse()
    return
  }
  if (!Array.isArray(raw) || !raw.length) invalidResponse()
  const ids = new Set<string>()
  for (const item of raw) {
    const { type, id, function: fn } = asJson(item)
    const { name, arguments: args } = asJson(fn)
    if (
      type !== 'function' ||
      typeof id !== 'string' ||
      !id.trim() ||
      ids.has(id) ||
      !tools.some((tool) => tool.name === name) ||
      typeof args !== 'string' ||
      !args.trim()
    )
      invalidResponse()
    ids.add(id)
  }
}
