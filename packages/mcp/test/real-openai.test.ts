/**
 * OpenAI MCP 工具 → 真实适配器（注入 fetch，不联网）：
 * 断言扁平字段与 parameters 确实落进 /responses 和 /images 的请求体。
 */
import { responsesSse } from '../../../test/responses'
import { recordedHandlers } from './handlers'
import { describe, expect, it } from 'vite-plus/test'

const handlersWith = (reply: (url: string) => Response) =>
  recordedHandlers('openai', { OPENAI_API_KEY: 'k' }, reply)

const PNG = 'iVBORw0KGgo='
const imageJson = () => Response.json({ data: [{ b64_json: PNG }], usage: { total_tokens: 1 } })

describe('MCP OpenAI 工具经真实适配器', () => {
  it('chat：prompt / system 进 input，reasoning_effort、verbosity、parameters 进请求体', async () => {
    const { handlers, captured } = handlersWith(() => responsesSse())
    await handlers.callTool('chat', {
      model: 'openai:gpt-6.1-terra',
      prompt: 'hi',
      system: 'be brief',
      reasoning_effort: 'low',
      verbosity: 'low',
      max_tokens: 64,
      parameters: { service_tier: 'flex' },
    })
    const request = captured.at(-1)!
    expect(request.url).toBe('https://api.openai.com/v1/responses')
    expect(request.body).toMatchObject({
      model: 'gpt-6.1-terra',
      reasoning: { effort: 'low' },
      text: { verbosity: 'low' },
      max_output_tokens: 64,
      service_tier: 'flex',
      store: false,
    })
    expect(JSON.stringify(request.body.input)).toContain('hi')
    expect(JSON.stringify(request.body.input)).toContain('be brief')
  })

  it('chat：声明里的字段按声明校验取值，声明外的原样透传', async () => {
    const { handlers, captured } = handlersWith(() => responsesSse())
    await expect(
      handlers.callTool('chat', {
        model: 'openai:gpt-6.1-terra',
        prompt: 'hi',
        reasoning_effort: 'bogus',
      }),
    ).rejects.toThrow(/reasoning_effort/)
    await handlers.callTool('chat', {
      model: 'openai:gpt-6.1-terra',
      prompt: 'hi',
      parameters: { metadata: { run: 'x' } },
    })
    expect(captured.at(-1)!.body.metadata).toEqual({ run: 'x' })
  })

  it('generate_image：声明外的 parameters 报错而不是静默忽略', async () => {
    const { handlers } = handlersWith(imageJson)
    await expect(
      handlers.callTool('generate_image', {
        model: 'openai:gpt-image-2.6-flare',
        prompt: '猫',
        parameters: { not_a_field: 1 },
      }),
    ).rejects.toThrow(/not_a_field/)
  })

  it('generate_image：aspect_ratio 换算成 size，quality / background / output_format / n 进请求体', async () => {
    const { handlers, captured } = handlersWith(imageJson)
    await handlers.callTool('generate_image', {
      model: 'openai:gpt-image-2.6-flare',
      prompt: '猫',
      aspect_ratio: '16:9',
      n: 2,
      quality: 'low',
      background: 'transparent',
      output_format: 'webp',
      parameters: { complexity: 'low' },
    })
    const request = captured[0]!
    expect(request.url).toBe('https://api.openai.com/v1/images/generations')
    expect(request.body).toMatchObject({
      model: 'gpt-image-2.6-flare',
      size: '1536x864',
      n: 2,
      quality: 'low',
      background: 'transparent',
      output_format: 'webp',
      complexity: 'low',
    })
  })

  it('generate_image：续编按请求 ID 复用上轮图片，默认不回传加密状态', async () => {
    const { handlers, captured } = handlersWith(() =>
      Response.json(
        { data: [{ b64_json: PNG, encrypted_edit_state: 'sensitive-state' }] },
        { headers: { 'x-request-id': 'req_next' } },
      ),
    )
    const result = await handlers.callTool('generate_image', {
      model: 'openai:gpt-image-2.6-sunburst',
      prompt: '改成白色背景',
      previous_request_id: 'req_first',
    })
    expect(result.isError).toBeFalsy()
    expect(captured[0]?.url).toBe('https://api.openai.com/v1/images/edits')
    expect(captured[0]?.body).toMatchObject({ previous_request_id: 'req_first' })
    expect(captured[0]?.body).not.toHaveProperty('images')
    expect(JSON.stringify(result)).toContain('req_next')
    expect(JSON.stringify(result)).not.toContain('sensitive-state')
  })

  it.each([
    ['gpt-image-2.6-sunburst', 'svg', 'max', { svg: { model: 'gpt-6.1-sol' } }],
    ['gpt-image-2.6-flare', 'gif', 'xhigh', { frame_count: 4, frame_duration_ms: 250 }],
  ] as const)('generate_image：%s 使用参考图生成 %s', async (model, format, quality, options) => {
    const { handlers, captured } = handlersWith(imageJson)
    const image = `data:image/png;base64,${PNG}`
    const result = await handlers.callTool('generate_image', {
      model: `openai:${model}`,
      prompt: '复用图里的小猫',
      images: [image],
      output_format: format,
      quality,
      size: '1024x1024',
      ...options,
    })
    expect(result.isError).toBeFalsy()
    expect(captured).toHaveLength(1)
    expect(captured[0]?.url).toBe('https://api.openai.com/v1/images/edits')
    expect(captured[0]?.body).toMatchObject({
      model,
      output_format: format,
      quality,
      images: [{ image_url: image }],
      ...options,
    })
  })

  it('generate_image：size 优先于 aspect_ratio；带 images 走 /images/edits', async () => {
    const { handlers, captured } = handlersWith(imageJson)
    await handlers.callTool('generate_image', {
      model: 'openai:gpt-image-2.6-flare',
      prompt: '换成蓝色',
      size: '1024x1024',
      aspect_ratio: '16:9',
      images: [`data:image/png;base64,${PNG}`],
    })
    const request = captured.at(-1)!
    expect(request.url).toBe('https://api.openai.com/v1/images/edits')
    expect(request.body.size).toBe('1024x1024')
    expect(JSON.stringify(request.body.images)).toContain('data:image/png;base64')
  })

  it('从声明派生的顶层字段也进请求体，不会被丢掉', async () => {
    const { handlers, captured } = handlersWith(() => responsesSse())
    const tools = await handlers.listTools()
    const chat = tools.find((tool) => tool.name === 'chat')!
    expect(Object.keys(chat.inputSchema.properties ?? {})).toContain('previous_response_id')
    await handlers.callTool('chat', {
      model: 'openai:gpt-6.1-terra',
      prompt: 'continue',
      previous_response_id: 'resp_1',
      service_tier: 'flex',
    })
    expect(captured.at(-1)!.body).toMatchObject({
      previous_response_id: 'resp_1',
      service_tier: 'flex',
    })
  })

  it('generate_image：声明派生的顶层字段（complexity）进请求体', async () => {
    const { handlers, captured } = handlersWith(imageJson)
    await handlers.callTool('generate_image', {
      model: 'openai:gpt-image-2.6-flare',
      prompt: '猫',
      complexity: 'low',
    })
    expect(captured[0]!.body.complexity).toBe('low')
  })

  it('同步平台不暴露 list_jobs，工具不声明与结果不符的 outputSchema', async () => {
    const { handlers } = handlersWith(imageJson)
    const tools = await handlers.listTools()
    const names = tools.map((tool) => tool.name)
    expect(names).not.toContain('list_jobs')
    for (const name of ['chat', 'generate_image', 'get_tool_help', 'list_capabilities'])
      expect(tools.find((tool) => tool.name === name)?.outputSchema).toBeUndefined()
  })

  it('embed：默认用 text-embedding-3-small，dimensions 进请求体', async () => {
    const { handlers, captured } = handlersWith(() =>
      Response.json({
        object: 'list',
        data: [{ object: 'embedding', index: 0, embedding: [0.1] }],
        model: 'text-embedding-3-small',
        usage: { prompt_tokens: 1, total_tokens: 1 },
      }),
    )
    const out = await handlers.callTool('embed', { texts: ['猫'], dimensions: 256 })
    expect(JSON.stringify(out)).toContain('0.1')
    expect(captured[0]!.url).toBe('https://api.openai.com/v1/embeddings')
    expect(captured[0]!.body).toMatchObject({
      model: 'text-embedding-3-small',
      input: ['猫'],
      dimensions: 256,
    })
  })
})
