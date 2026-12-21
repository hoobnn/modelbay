import type { JSONObject } from '@ai-sdk/provider'
import {
  ProviderError,
  type ChatExecution,
  type ModelExecutor,
  type ChatMessage,
  type ChatToolCall,
  type ProviderOutput,
} from '@modelbay/core'
import {
  generateText,
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  Output,
  streamText,
  tool,
} from 'ai'
import { z } from 'zod'
import { providerError, transport } from './transport'
import { isJson } from '../http'

async function toMessages(opts: ChatExecution): Promise<ModelMessage[]> {
  const text = (content: ChatMessage['content']) =>
    typeof content === 'string'
      ? content
      : content.map((p) => (p.type === 'text' ? p.text : '')).join('')
  const messages = await Promise.all(
    opts.input.messages.map(async (m): Promise<ModelMessage> => {
      if (m.role === 'system') return { role: 'system', content: text(m.content) }
      if (m.role === 'tool')
        return {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: m.toolCallId ?? '',
              toolName: m.toolName ?? '',
              output: { type: 'text', value: text(m.content) },
            },
          ],
        }
      if (m.role === 'assistant') {
        const said = text(m.content)
        const saved = m.continuation?.model === opts.model ? m.continuation : undefined
        const encrypted = opts.protocol === 'responses' && saved?.encryptedContent
        const reasoning = opts.replayReasoning && saved?.reasoningContent
        const opaque = opts.replayEncrypted && saved?.encryptedContent
        if (!m.toolCalls?.length && !encrypted && !reasoning && !opaque)
          return { role: 'assistant', content: said }
        return {
          role: 'assistant',
          ...(opaque
            ? { providerOptions: { openaiCompatible: { encrypted_content: opaque } } }
            : {}),
          content: [
            // openai-compatible 把 reasoning 分片写回 assistant 消息的 reasoning_content
            ...(reasoning ? [{ type: 'reasoning' as const, text: reasoning }] : []),
            ...(encrypted
              ? [
                  {
                    type: 'reasoning' as const,
                    text: '',
                    providerOptions: {
                      openai: { reasoningEncryptedContent: encrypted },
                    },
                  },
                ]
              : []),
            ...(said ? [{ type: 'text' as const, text: said }] : []),
            ...(m.toolCalls ?? []).map((c) => ({
              type: 'tool-call' as const,
              toolCallId: c.id,
              toolName: c.name,
              input: c.arguments,
            })),
          ],
        }
      }
      if (typeof m.content === 'string') return { role: 'user', content: m.content }
      return {
        role: 'user',
        content: await Promise.all(
          m.content.map(async (p) =>
            p.type === 'text'
              ? p
              : { type: 'file' as const, mediaType: 'image', data: await opts.image(p.image) },
          ),
        ),
      }
    }),
  )
  if (opts.input.jsonSchema && opts.structured !== 'json_schema')
    messages.unshift({
      role: 'system',
      content:
        opts.structured === 'prompt'
          ? `Return only valid JSON matching this schema, without Markdown or explanation: ${JSON.stringify(opts.input.jsonSchema)}`
          : `Return only JSON matching this schema: ${JSON.stringify(opts.input.jsonSchema)}`,
    })
  return messages
}

/** 平台返回的结构化结果按请求里的 JSON Schema 校验 */
function outputSchema(schema: Record<string, unknown>) {
  let validator: z.ZodType | null = null
  try {
    validator = z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0])
  } catch {
    // Schema 用了 zod 不支持的写法时只检查是不是 JSON
  }
  return jsonSchema(schema, {
    validate: (value) => {
      if (!validator) return { success: true, value }
      const r = validator.safeParse(value)
      return r.success ? { success: true, value: r.data } : { success: false, error: r.error }
    },
  })
}

async function chatModel(opts: ChatExecution): Promise<LanguageModel> {
  if (opts.protocol === 'responses') {
    const { createOpenAI } = await import('@ai-sdk/openai')
    return createOpenAI(transport(opts)).responses(opts.model)
  }
  const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible')
  const { onStreamChunk } = opts
  return createOpenAICompatible({
    name: 'modelbay',
    ...transport(opts),
    includeUsage: true,
    supportsStructuredOutputs: opts.structured === 'json_schema',
    transformRequestBody: opts.transformRequestBody,
    metadataExtractor: onStreamChunk && {
      extractMetadata: async () => undefined,
      createStreamExtractor: () => ({
        processChunk: onStreamChunk,
        buildMetadata: () => undefined,
      }),
    },
  }).chatModel(opts.model)
}

/** Execute one conversation without automatic retries or tool execution. */
export async function chat(opts: ChatExecution): ReturnType<ModelExecutor['chat']> {
  const { input, label } = opts
  const responses = opts.protocol === 'responses'
  const extra = input.extra ?? {}
  const model = await chatModel(opts)
  const providerOptions: Record<string, JSONObject> = responses
    ? {
        openai: {
          ...(typeof extra.store === 'boolean' ? { store: extra.store } : {}),
          // 其余 include 条目可能来自更新的接口版本，由平台合并进原始请求体。
          ...(Array.isArray(extra.include) && extra.include.includes('reasoning.encrypted_content')
            ? { include: ['reasoning.encrypted_content'] }
            : {}),
          ...(typeof extra.previous_response_id === 'string'
            ? { previousResponseId: extra.previous_response_id }
            : {}),
          ...(typeof extra.conversation === 'string' ? { conversation: extra.conversation } : {}),
        },
      }
    : { modelbay: extra as JSONObject }
  const options = {
    model,
    messages: await toMessages(opts),
    allowSystemInMessages: true,
    // 平台已完成素材读取或签名，含 oss:// 的地址交给上游，禁止绕过 ctx.fetch 下载。
    experimental_download: async (files: unknown[]) => files.map(() => null),
    // 只抑制本次调用的兼容提示，不修改进程的 AI_SDK_LOG_WARNINGS。
    onWarning: () => {},
    temperature: input.temperature,
    maxOutputTokens: input.maxTokens,
    maxRetries: 0,
    abortSignal: opts.signal,
    providerOptions,
    ...(input.jsonSchema
      ? {
          output: Output.object({
            schema: outputSchema(input.jsonSchema),
            name: 'modelbay_output',
          }),
        }
      : {}),
    // 工具只声明不执行：模型要调用时把调用交回宿主，由智能体循环执行后再发下一轮
    ...(input.tools?.length
      ? {
          tools: Object.fromEntries(
            input.tools.map((t) => [
              t.name,
              tool({ description: t.description, inputSchema: jsonSchema(t.parameters) }),
            ]),
          ),
          toolChoice: input.toolChoice ?? 'auto',
        }
      : {}),
  }
  let failure: unknown = null
  let terminal = false
  const run = () =>
    opts.stream === false
      ? generateText(options)
      : streamText({
          ...options,
          include: { rawChunks: responses },
          onChunk: ({ chunk }) => {
            if (
              chunk.type === 'raw' &&
              isJson(chunk.rawValue) &&
              ['response.completed', 'response.incomplete', 'response.failed', 'error'].includes(
                String(chunk.rawValue.type),
              )
            )
              terminal = true
            if (chunk.type === 'text-delta' && chunk.text) opts.onText?.({ text: chunk.text })
          },
          onError: ({ error }) => {
            failure ??= error
          },
        })
  const fail = (thrown: unknown) => {
    const cause = failure ?? thrown
    const known = providerError(cause)
    if (known) return known
    // 流里的错误帧：AI SDK 包成 AI_StreamProviderError（带 message / code / type），也可能是原对象
    if (opts.streamError && cause instanceof Error && cause.name === 'AI_StreamProviderError') {
      const { code, type } = cause as Error & { code?: unknown; type?: unknown }
      return opts.streamError({ message: cause.message, code, type })
    }
    if (opts.streamError && cause && typeof cause === 'object' && !(cause instanceof Error))
      return opts.streamError(cause as Record<string, unknown>)
    if (opts.signal.aborted)
      return new ProviderError('cancelled', `${label}对话已取消`, { outcome: 'unknown' })
    // 解析异常可能携带原始请求和完整回复，只传递平台已经归类的错误。
    return new ProviderError('unknown', `${label}返回的对话数据无法解析；请勿自动重新提交`, {
      outcome: 'unknown',
      retryable: false,
    })
  }
  let text: string
  let finishReason: string
  let usage: { inputTokens?: number; outputTokens?: number }
  let calls: ChatToolCall[]
  let result: Awaited<ReturnType<typeof run>>
  try {
    result = await run()
    text = await result.text
    finishReason = await result.finishReason
    usage = await result.usage
    calls = (await result.toolCalls).map((c) => {
      // 部分兼容端点会返回服务端预置工具。没有本地工具表时 SDK 标为动态调用，参数仍须是对象。
      if (!isJson(c.input) || (c.invalid && input.tools?.length))
        throw new ProviderError('unknown', `${label}返回的工具调用不完整或无效`)
      return { id: c.toolCallId, name: c.toolName, arguments: c.input }
    })
  } catch (e) {
    throw fail(e)
  }
  if (failure) throw fail(failure)
  if (responses && opts.stream !== false && !terminal)
    throw new ProviderError('unknown', `${label} 回答不完整，未收到结束事件；请勿直接重提`, {
      outcome: 'unknown',
      retryable: false,
    })
  if (finishReason === 'content-filter')
    throw new ProviderError('content_policy', `${label}拒绝生成此内容`)
  if (!text && !calls.length) throw new ProviderError('unknown', `${label}响应缺少对话内容`)
  if (input.jsonSchema && finishReason === 'length')
    throw new ProviderError('unknown', '结构化输出被 token 上限截断')
  let outputs: ProviderOutput[] = [
    ...(text ? [{ type: 'text' as const, text }] : []),
    ...(calls.length ? [{ type: 'tool_calls' as const, calls }] : []),
  ]
  if (responses && calls.length) {
    const reasoning = await result.reasoning
    const encrypted = reasoning
      .map((p) => p.providerMetadata?.openai?.reasoningEncryptedContent)
      .find((value): value is string => typeof value === 'string' && !!value)
    if (encrypted) {
      const output = outputs.find((p) => p.type === 'tool_calls')
      if (output?.type === 'tool_calls')
        output.continuation = { model: opts.model, encryptedContent: encrypted }
    }
  }
  if (opts.replayReasoning && calls.length) {
    const reasoning = await result.reasoningText
    const output = outputs.find((p) => p.type === 'tool_calls')
    if (reasoning && output?.type === 'tool_calls')
      output.continuation = { model: opts.model, reasoningContent: reasoning }
  }
  if (input.jsonSchema && !calls.length) {
    try {
      outputs = [{ type: 'json', value: await result.output }]
    } catch {
      throw new ProviderError('unknown', `${label}返回的结构化内容不是有效 JSON 或不符合 Schema`, {
        outcome: 'unknown',
        retryable: false,
      })
    }
  }
  return {
    state: 'succeeded' as const,
    outputs,
    usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
  }
}
