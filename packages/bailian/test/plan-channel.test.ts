/** 百炼 Token Plan 渠道：套餐 Key 与域名、别名、能力校验，按量渠道拒绝套餐独有模型。 */
import { describe, expect, it } from 'vite-plus/test'
import { bailianAdapter, bailianPlatform, models } from '../src/index'
import { createBailianPlanAdapter, PLAN_API_KEY, QWEN_PLAN_API_KEY } from '../src/plan'
import { fakeContext, sse } from './helpers'

const DONE = sse(
  'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
)
const plan = createBailianPlanAdapter(models)
const chat = (model: string) => ({
  capability: 'text.chat' as const,
  model,
  input: { messages: [{ role: 'user' as const, content: '你好' }] },
})

describe('百炼 Token Plan 渠道', () => {
  it('走套餐域名与套餐 Key；渠道前缀解析成渠道 ID', async () => {
    for (const model of [
      'qwen4-max',
      'glm-5.4',
      'bailian-plan:qwen3.8-max',
      'bailian-plan:deepseek-v4.1-flash-1017',
      'bailian-plan:deepseek-v4.1-flash-1214',
    ]) {
      const { ctx, calls } = fakeContext([DONE.clone()], {
        secrets: { BAILIAN_API_KEY: 'api-key', [PLAN_API_KEY]: 'plan-key' },
      })
      const out = await plan.submit(chat(model), ctx)
      expect(out.state).toBe('succeeded')
      const call = calls()[0]!
      expect(call.url).toBe(
        'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions',
      )
      expect(new Headers(call.headers).get('authorization')).toBe('Bearer plan-key')
      expect(call.body.model).toBe(model.replace('bailian-plan:', ''))
    }
  })

  it.each(['deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017', 'deepseek-v4.1-flash-1214'])(
    '按量请求保留完整的滚动版或快照 ID %s',
    async (model) => {
      const { ctx, calls } = fakeContext([DONE.clone()])
      await bailianAdapter.submit(chat(model), ctx)
      expect(calls()[0]?.body.model).toBe(model)
    },
  )

  it('没配套餐 Key 报 auth；不兼容能力和套餐外模型在发请求前拒绝', async () => {
    const { ctx, fetch } = fakeContext([], { secrets: { BAILIAN_API_KEY: 'api-key' } })
    await expect(plan.submit(chat('qwen4-max'), ctx)).rejects.toMatchObject({
      code: 'auth',
    })
    const keyed = fakeContext([], { secrets: { [PLAN_API_KEY]: 'plan-key' } })
    await expect(
      plan.submit(
        { capability: 'image.generate', model: 'qwen-image-3.0', input: { prompt: '猫' } },
        keyed.ctx,
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(plan.submit(chat('qwen-image-3.0-pro'), keyed.ctx)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(keyed.fetch).not.toHaveBeenCalled()
  })

  it('按量渠道拒绝只在套餐里的模型，不用按量 Key 发出去', async () => {
    const { ctx, fetch } = fakeContext([])
    await expect(bailianAdapter.submit(chat('qwen4-max-preview'), ctx)).rejects.toThrow(
      'bailian-plan',
    )
    expect(fetch).not.toHaveBeenCalled()
  })

  it('qwen4-max 走按量端点，不与套餐预览模型互换', async () => {
    const { ctx, calls } = fakeContext([DONE.clone()], {
      secrets: { BAILIAN_API_KEY: 'api-key', [PLAN_API_KEY]: 'plan-key' },
    })
    await expect(bailianAdapter.submit(chat('qwen4-max'), ctx)).resolves.toMatchObject({
      state: 'succeeded',
    })
    expect(calls()[0]).toMatchObject({
      url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      body: { model: 'qwen4-max' },
    })
    expect(new Headers(calls()[0]?.headers).get('authorization')).toBe('Bearer api-key')

    const keyed = fakeContext([], { secrets: { [PLAN_API_KEY]: 'plan-key' } })
    await expect(plan.submit(chat('qwen4-max-preview'), keyed.ctx)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(keyed.fetch).not.toHaveBeenCalled()
  })

  it('工具调用多轮：思考内容放进 continuation，下一轮按 reasoning_content 回传', async () => {
    const first = sse(
      [
        '{"choices":[{"delta":{"reasoning_content":"先查天气"}}]}',
        '{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","type":"function","function":{"name":"weather","arguments":"{\\"city\\":\\"杭州\\"}"}}]},"finish_reason":"tool_calls"}]}',
      ]
        .map((line) => `data: ${line}\n\n`)
        .join('') + 'data: [DONE]\n\n',
    )
    const keys = { secrets: { [PLAN_API_KEY]: 'plan-key' } }
    const tools = [{ name: 'weather', parameters: { type: 'object', properties: {} } }]
    const one = fakeContext([first], keys)
    const out = await plan.submit(
      { ...chat('qwen4-max'), input: { ...chat('').input, tools } } as never,
      one.ctx,
    )
    const call =
      out.state === 'succeeded' ? out.outputs.find((o) => o.type === 'tool_calls') : undefined
    expect(call).toMatchObject({
      calls: [{ id: 'c1', name: 'weather' }],
      continuation: { model: 'qwen4-max', reasoningContent: '先查天气' },
    })

    const two = fakeContext([DONE.clone()], keys)
    await plan.submit(
      {
        ...chat('qwen4-max'),
        input: {
          tools,
          messages: [
            { role: 'user', content: '杭州天气' },
            {
              role: 'assistant',
              content: '',
              toolCalls: call!.type === 'tool_calls' ? call!.calls : [],
              continuation: call!.type === 'tool_calls' ? call!.continuation : undefined,
            },
            { role: 'tool', toolCallId: 'c1', toolName: 'weather', content: '晴' },
          ],
        },
      } as never,
      two.ctx,
    )
    expect(two.body().messages[1]).toMatchObject({
      role: 'assistant',
      reasoning_content: '先查天气',
    })
  })

  it('平台登记三个渠道：任一渠道的 Key 都能启动', () => {
    expect(bailianPlatform.createAdapters().map((item) => item.channels)).toEqual([
      ['bailian'],
      ['bailian-plan'],
      ['qwen-plan'],
    ])
    expect(bailianPlatform.secrets.required).toEqual([
      ['BAILIAN_API_KEY'],
      [PLAN_API_KEY],
      [QWEN_PLAN_API_KEY],
    ])
  })
})
