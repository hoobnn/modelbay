/** Chat Completions 的函数工具由宿主执行，适配器只转换声明、调用和对话历史。 */
import {
  ProviderError,
  type CapabilityInput,
  type ChatMessage,
  type ChatTool,
  type ChatToolCall,
  type ModelDeclaration,
  type ProviderOutput,
} from '@modelbay/core'
import { asJson, isJson, type Json } from './http'

export function chatTools(
  input: CapabilityInput<'text.chat'>,
  spec?: ModelDeclaration,
): ChatTool[] {
  // 官方接口只列出 tools，未声明 tool_choice。禁用时省略工具，不能保证强制调用。
  if (input.toolChoice === 'required')
    throw new ProviderError('invalid_input', 'MiniMax 对话暂不支持强制调用工具')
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
  return tools
}

/** 与正文分开续传思考字段，切换模型时不复用。 */
export function toolHistory(message: ChatMessage, model: string): Json {
  if (message.role === 'tool') {
    if (
      typeof message.toolCallId !== 'string' ||
      !message.toolCallId.trim() ||
      typeof message.content !== 'string'
    )
      throw new ProviderError('invalid_input', 'MiniMax 工具结果需要 toolCallId 和文本内容')
    return { tool_call_id: message.toolCallId }
  }
  if (message.role !== 'assistant' || !message.toolCalls?.length) return {}
  const saved = message.continuation
  return {
    tool_calls: message.toolCalls.map(({ id, name, arguments: args }) => ({
      id,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    })),
    ...(saved?.model === model && saved.reasoningContent
      ? { reasoning_content: saved.reasoningContent }
      : {}),
  }
}

function invalidResponse(): never {
  throw new ProviderError('unknown', 'MiniMax 返回的工具调用不完整或无效', { retryable: false })
}

/** 仅把完整、已声明、参数为 JSON 对象的调用交给宿主。 */
export function toolOutput(
  choice: Json,
  tools: ChatTool[],
  model: string,
): ProviderOutput | undefined {
  const message = asJson(choice.message)
  const raw = message.tool_calls
  if (choice.finish_reason !== 'tool_calls') {
    if (Array.isArray(raw) && raw.length) invalidResponse()
    return
  }
  if (!Array.isArray(raw) || !raw.length) invalidResponse()
  const ids = new Set<string>()
  const calls: ChatToolCall[] = raw.map((item) => {
    const call = asJson(item)
    const { id } = call
    const fn = asJson(call.function)
    const { name } = fn
    if (
      call.type !== 'function' ||
      typeof id !== 'string' ||
      !id.trim() ||
      ids.has(id) ||
      typeof name !== 'string' ||
      !tools.some((tool) => tool.name === name) ||
      typeof fn.arguments !== 'string'
    )
      invalidResponse()
    ids.add(id)
    let args: unknown
    try {
      args = JSON.parse(fn.arguments)
    } catch {
      invalidResponse()
    }
    if (!isJson(args)) invalidResponse()
    return { id, name, arguments: args }
  })
  const reasoning = message.reasoning_content
  return {
    type: 'tool_calls',
    calls,
    ...(typeof reasoning === 'string' && reasoning
      ? { continuation: { model, reasoningContent: reasoning } }
      : {}),
  }
}
