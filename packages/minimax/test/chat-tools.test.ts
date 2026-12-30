import type { CapabilityInput, ChatMessage } from '@modelbay/core'
import { describe, expect, it } from 'vite-plus/test'
import { minimaxAdapter } from '../src/index'
import { hostContext } from './helpers'

const weather = {
  name: 'get_weather',
  description: '查询天气',
  parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
}
const user: ChatMessage = { role: 'user', content: '北京和成都天气如何？' }
const input = { messages: [user], tools: [weather] }
const wireCall = (id: string, city: string) => ({
  id,
  type: 'function',
  function: { name: weather.name, arguments: JSON.stringify({ city }) },
})
const calls = [wireCall('a', '北京'), wireCall('b', '成都')]
const reply = (message: unknown, finish_reason = 'tool_calls') => ({
  choices: [{ message, finish_reason }],
  usage: { prompt_tokens: 6, completion_tokens: 4 },
})
const request = (body: CapabilityInput<'text.chat'>, model = 'minimax:MiniMax-M4') => ({
  capability: 'text.chat' as const,
  model,
  input: body,
})

describe('MiniMax Chat Completions 工具调用', () => {
  it('结构化任务先交回工具调用，只校验最后一轮 JSON', async () => {
    const { ctx, fetch, body } = hostContext([
      reply({ content: '', tool_calls: [calls[0]] }),
      reply({ content: '```json\n{"forecast":"晴"}\n```' }, 'stop'),
    ])
    const jsonSchema = {
      type: 'object',
      properties: { forecast: { type: 'string' } },
      required: ['forecast'],
    }
    const first = await minimaxAdapter.submit(request({ ...input, jsonSchema }), ctx)
    expect(first).toMatchObject({ outputs: [{ type: 'tool_calls', calls: [{ id: 'a' }] }] })
    const next = await minimaxAdapter.submit(
      request({
        ...input,
        jsonSchema,
        messages: [
          user,
          {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: 'a', name: weather.name, arguments: { city: '北京' } }],
          },
          { role: 'tool', toolCallId: 'a', content: '晴' },
        ],
      }),
      ctx,
    )
    expect(next).toMatchObject({ outputs: [{ type: 'json', value: { forecast: '晴' } }] })
    expect(body(1)).not.toHaveProperty('response_format')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('保留并行调用、可见文本和用量，下一轮按 ID 关联工具结果并续传可选的思考内容', async () => {
    const message = { content: '查询中', reasoning_content: 'opaque', tool_calls: calls }
    const { ctx, body, fetch } = hostContext([
      reply(message),
      reply({ content: '北京晴，成都多云。', reasoning_content: 'private' }, 'stop'),
    ])
    const result = await minimaxAdapter.submit(
      request({ ...input, toolChoice: 'auto', extra: { tools: [], tool_choice: 'required' } }),
      ctx,
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(body().tools).toEqual([{ type: 'function', function: weather }])
    expect(body()).not.toHaveProperty('tool_choice')
    expect(result).toMatchObject({ state: 'succeeded', usage: { inputTokens: 6, outputTokens: 4 } })
    if (result.state !== 'succeeded') throw new Error('未返回工具调用')
    expect(result.outputs).toEqual([
      { type: 'text', text: '查询中' },
      {
        type: 'tool_calls',
        calls: [
          { id: 'a', name: weather.name, arguments: { city: '北京' } },
          { id: 'b', name: weather.name, arguments: { city: '成都' } },
        ],
        continuation: { model: 'MiniMax-M4', reasoningContent: 'opaque' },
      },
    ])
    const output = result.outputs[1]
    if (output?.type !== 'tool_calls') throw new Error('未返回工具调用')
    const messages: ChatMessage[] = [
      user,
      {
        role: 'assistant',
        content: '查询中',
        toolCalls: output.calls,
        continuation: output.continuation,
      },
      { role: 'tool', toolCallId: 'b', content: '多云' },
      { role: 'tool', toolCallId: 'a', content: '晴' },
    ]
    const end = await minimaxAdapter.submit(request({ ...input, messages }, 'MiniMax-M4'), ctx)
    expect(body(1).messages).toEqual([
      user,
      { role: 'assistant', ...message },
      { role: 'tool', tool_call_id: 'b', content: '多云' },
      { role: 'tool', tool_call_id: 'a', content: '晴' },
    ])
    expect(end).toMatchObject({ outputs: [{ type: 'text', text: '北京晴，成都多云。' }] })
    expect(JSON.stringify(end)).not.toContain('private')
  })

  it.each([
    'MiniMax-M4',
    'MiniMax-M4-Highspeed',
    'MiniMax-M3.1-Flash',
    'DeepSeek-Flash',
    'MiniMax-M3',
  ])('%s 接收无正文的调用，切换模型时不发送原模型的思考内容', async (model) => {
    const { ctx, body } = hostContext([reply({ content: '', tool_calls: [calls[0]] })])
    const result = await minimaxAdapter.submit(
      request(
        {
          ...input,
          messages: [
            {
              role: 'assistant',
              content: '上文',
              continuation: { model: 'other', reasoningContent: 'private' },
              toolCalls: [{ id: 'prev', name: weather.name, arguments: { city: '上海' } }],
            },
            { role: 'tool', toolCallId: 'prev', content: '雨' },
            user,
          ],
        },
        model,
      ),
      ctx,
    )
    expect(body().messages[0]).toEqual({
      role: 'assistant',
      content: '上文',
      tool_calls: [wireCall('prev', '上海')],
    })
    expect(result).toMatchObject({ outputs: [{ type: 'tool_calls', calls: [{ id: 'a' }] }] })
    expect(JSON.stringify(result)).not.toContain('continuation')
  })

  it('禁用工具时不发送定义，保留最后一个工具结果供模型作答', async () => {
    const { ctx, body } = hostContext([reply({ content: '下雨' }, 'stop')])
    await minimaxAdapter.submit(
      request({
        ...input,
        toolChoice: 'none',
        messages: [
          user,
          {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: 'a', name: weather.name, arguments: { city: '北京' } }],
          },
          { role: 'tool', toolCallId: 'a', content: '雨' },
        ],
      }),
      ctx,
    )
    expect(body()).not.toHaveProperty('tools')
    expect(body()).not.toHaveProperty('tool_choice')
    expect(body().messages[2]).toEqual({ role: 'tool', tool_call_id: 'a', content: '雨' })
  })

  it('M4 支持强制调用和关闭并行调用', async () => {
    const { ctx, body } = hostContext([reply({ content: '', tool_calls: [calls[0]] })])
    await minimaxAdapter.submit(
      request({ ...input, toolChoice: 'required', extra: { parallel_tool_calls: false } }),
      ctx,
    )
    expect(body()).toMatchObject({ tool_choice: 'required', parallel_tool_calls: false })
  })

  it.each([
    ['MiniMax-M4', 'object', { type: 'json_object' }],
    ['MiniMax-M4', 'array', undefined],
    ['MiniMax-M4-Highspeed', 'object', undefined],
  ])('%s 按声明和 Schema 类型 %s 决定是否发送 json_object', async (model, type, expected) => {
    const { ctx, body } = hostContext([reply({ content: type === 'array' ? '[]' : '{}' }, 'stop')])
    await minimaxAdapter.submit(request({ messages: [user], jsonSchema: { type } }, model), ctx)
    expect(body().response_format).toEqual(expected)
  })

  it('在 HTTP 前拒绝不支持的强制调用、同名工具、缺少 ID 的结果或未声明能力的模型', async () => {
    const { ctx, fetch } = hostContext([])
    for (const req of [
      request({ ...input, toolChoice: 'required' }, 'MiniMax-M4-Highspeed'),
      request({ messages: [user], toolChoice: 'required' }),
      request({ ...input, tools: [weather, weather] }),
      request({ ...input, messages: [user, { role: 'tool', content: '晴' }] }),
      { ...request(input, 'unknown'), remoteOnly: true },
    ]) {
      await expect(minimaxAdapter.submit(req, ctx)).rejects.toMatchObject({ code: 'invalid_input' })
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('不把残缺、未声明或无法区分的调用交给宿主，也不在报错里带出参数', async () => {
    const bad = (args: string) => ({
      ...calls[0],
      function: { name: weather.name, arguments: args },
    })
    for (const response of [
      reply({ tool_calls: [] }),
      reply({ tool_calls: [{ ...calls[0], id: '' }] }),
      reply({ tool_calls: [calls[0], calls[0]] }),
      reply({ tool_calls: [{ ...calls[0], function: { name: 'unknown', arguments: '{}' } }] }),
      reply({ tool_calls: [bad('{"private":')] }),
      reply({ tool_calls: [bad('[]')] }),
      reply({ tool_calls: calls }, 'length'),
    ]) {
      const { ctx } = hostContext([response])
      await expect(minimaxAdapter.submit(request(input), ctx)).rejects.toMatchObject({
        code: 'unknown',
        retryable: false,
        message: expect.not.stringContaining('private'),
      })
    }
  })
})
