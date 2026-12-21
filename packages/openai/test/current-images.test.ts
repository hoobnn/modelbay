import { describe, expect, it } from 'vite-plus/test'
import { openaiAdapter } from '../src/index'
import { buildImageBody, buildEditBody, parseImageResponse } from '../src/media'
import { fakeContext } from './helpers'

const model = 'gpt-image-2.6-sunburst'
const ref = { assetId: 'source', kind: 'image' as const }
const context = () =>
  fakeContext([], {
    assets: { load: async () => ({ data: new Uint8Array([1]), mime: 'image/png' }) },
  }).ctx

describe('GPT Image 2.6 请求与返回', () => {
  it('保存首轮和继续编辑都使用 edits，响应头的 ID 随轮次更新，store=false 停止返回 ID', async () => {
    const reply = (id: string) =>
      Response.json(
        { data: [{ b64_json: 'AQ==', encrypted_edit_state: 'hidden' }] },
        { headers: { 'X-Request-Id': id } },
      )
    const call = fakeContext([reply('req_1'), reply('req_2'), reply('req_3')], {
      assets: context().assets,
    })
    const edit = (extra: Record<string, unknown>, references?: (typeof ref)[]) =>
      openaiAdapter.submit(
        {
          capability: 'image.generate',
          model,
          input: { prompt: 'Add a shadow', references, extra },
        },
        call.ctx,
      )
    expect(await edit({ store: true }, [ref])).toMatchObject({
      outputs: [{ type: 'file' }, { type: 'json', value: { request_id: 'req_1' } }],
      usage: { images: 1 },
    })
    expect(call.body()).toMatchObject({
      store: true,
      images: [{ image_url: 'data:image/png;base64,AQ==' }],
    })
    const next = await edit({ previous_request_id: 'req_1' })
    expect(next).toMatchObject({
      outputs: [{ type: 'file' }, { type: 'json', value: { request_id: 'req_2' } }],
    })
    expect(JSON.stringify(next)).not.toContain('hidden')
    expect(call.body(1)).toMatchObject({ previous_request_id: 'req_1', prompt: 'Add a shadow' })
    expect(call.body(1)).not.toHaveProperty('images')
    expect(call.body(1)).not.toHaveProperty('store')
    const last = await edit({ previous_request_id: 'req_2', store: false })
    expect(last).toMatchObject({ outputs: [{ type: 'file' }] })
    expect(call.body(2)).toMatchObject({ previous_request_id: 'req_2', store: false })
    expect(call.fetch.mock.calls.map(([url]) => url)).toEqual(
      Array(3).fill('https://api.openai.com/v1/images/edits'),
    )
  })

  it.each([model, 'gpt-image-2.6-flare'])(
    '%s 仅按需取回状态，下一轮原样发送并保留图片顺序',
    async (id) => {
      const response = { data: [{ b64_json: 'AQ==', encrypted_edit_state: 'state+1/==' }] }
      const call = fakeContext([response, response, { data: [{ b64_json: 'Ag==' }] }], {
        assets: {
          load: async (assetId) => ({
            data: new Uint8Array([assetId === 'source' ? 1 : 2]),
            mime: 'image/png',
          }),
        },
      })
      const generate = (extra: Record<string, unknown>, references?: (typeof ref)[]) =>
        openaiAdapter.submit(
          {
            capability: 'image.generate',
            model: id,
            input: { prompt: 'Change lighting', references, extra },
          },
          call.ctx,
        )
      expect(await generate({})).toMatchObject({ outputs: [{ type: 'file' }] })
      expect(await generate({ return_edit_state: true })).toMatchObject({
        outputs: [
          { type: 'file' },
          { type: 'json', value: { encrypted_edit_state: 'state+1/==' } },
        ],
        usage: { images: 1 },
      })
      expect(call.fetch.mock.calls[1]?.[0]).toMatch(/\/images\/generations$/)
      expect(call.body(1)).not.toHaveProperty('return_edit_state')
      const next = await generate(
        { encrypted_edit_state: 'state+1/==', return_edit_state: true, output_format: 'webp' },
        [ref, { ...ref, assetId: 'hint' }],
      )
      expect(call.fetch.mock.calls[2]?.[0]).toMatch(/\/images\/edits$/)
      expect(call.body(2)).toMatchObject({
        encrypted_edit_state: 'state+1/==',
        images: [
          { image_url: 'data:image/png;base64,AQ==' },
          { image_url: 'data:image/png;base64,Ag==' },
        ],
      })
      expect(call.body(2)).not.toHaveProperty('return_edit_state')
      expect(next).toMatchObject({ outputs: [{ type: 'file', mime: 'image/webp' }] })
    },
  )

  it('上游在异常中回显编辑状态时脱敏且不会自动重试', async () => {
    const state = 'private-state'
    const call = fakeContext(
      [Response.json({ error: { message: 'invalid ' + state } }, { status: 400 })],
      { assets: context().assets },
    )
    await expect(
      openaiAdapter.submit(
        {
          capability: 'image.generate',
          model,
          input: { prompt: 'Edit', references: [ref], extra: { encrypted_edit_state: state } },
        },
        call.ctx,
      ),
    ).rejects.toMatchObject({
      message: 'invalid [redacted]',
      cause: { message: 'invalid [redacted]' },
    })
    expect(call.fetch).toHaveBeenCalledTimes(1)
  })

  it('文生图批量一次提交，保留 GIF 选项和 SVG 的独立用量', async () => {
    const { ctx, fetch, body } = fakeContext([
      { data: [{ b64_json: 'AQ==' }, { b64_json: 'Ag==' }] },
      {
        data: [{ b64_json: 'Aw==' }],
        usage: { input_tokens: 2, output_tokens: 3 },
        svg_usage: { input_tokens: 4, output_tokens: 5 },
      },
    ])
    const generate = (count: number, extra: Record<string, unknown>) =>
      openaiAdapter.submit(
        {
          capability: 'image.generate',
          model,
          input: { prompt: 'cat', count, extra },
        },
        ctx,
      )
    const gif = await generate(2, {
      output_format: 'gif',
      frame_count: 9,
      frame_duration_ms: 120,
      safety_identifier: 'hash',
    })
    expect(gif).toMatchObject({
      usage: { images: 2 },
      outputs: [{ mime: 'image/gif' }, { mime: 'image/gif' }],
    })
    expect(body()).toMatchObject({
      model,
      n: 2,
      frame_count: 9,
      frame_duration_ms: 120,
      safety_identifier: 'hash',
      output_format: 'gif',
    })
    const svg = await generate(1, { output_format: 'svg', svg: { model: 'author' } })
    expect(svg).toMatchObject({
      usage: { images: 1, inputTokens: 6, outputTokens: 8 },
      outputs: [{ mime: 'image/svg+xml' }],
    })
    expect(body(1)).toMatchObject({ n: 1, output_format: 'svg', svg: { model: 'author' } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('区分发送前取消和网关超时，提交失败时只返回脱敏错误', async () => {
    const request = { capability: 'image.generate' as const, model, input: { prompt: 'cat' } }
    const cancelled = fakeContext([], { signal: AbortSignal.abort() })
    await expect(openaiAdapter.submit(request, cancelled.ctx)).rejects.toMatchObject({
      code: 'cancelled',
      retryable: false,
    })
    expect(cancelled.fetch).not.toHaveBeenCalled()
    const { ctx, fetch } = fakeContext([
      Response.json({ error: { message: 'timeout test-secret' } }, { status: 504 }),
    ])
    await expect(openaiAdapter.submit(request, ctx)).rejects.toMatchObject({
      code: 'timeout',
      outcome: 'unknown',
      retryable: false,
      message: 'timeout [redacted]',
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([200, 403, 429])('HTTP %i 的明确额度拒绝保留归类并脱敏', async (status) => {
    const error = { code: 'insufficient_quota', message: 'denied test-secret' }
    const { ctx, fetch } = fakeContext([
      Response.json(status === 403 ? error : { error }, { status }),
    ])
    const failure = openaiAdapter.submit(
      { capability: 'image.generate', model, input: { prompt: 'cat' } },
      ctx,
    )
    await expect(failure).rejects.toMatchObject({
      code: 'quota',
      retryable: false,
      message: 'denied [redacted]',
      cause: { status, code: 'insufficient_quota', message: 'denied [redacted]' },
    })
    await expect(failure).rejects.not.toHaveProperty('outcome', 'unknown')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('读图片响应时取消仍可能已计费', async () => {
    const controller = new AbortController()
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(reader) {
          controller.abort()
          reader.error(controller.signal.reason)
        },
      },
      { highWaterMark: 0 },
    )
    const { ctx, fetch } = fakeContext([new Response(stream)], { signal: controller.signal })
    await expect(
      openaiAdapter.submit({ capability: 'image.generate', model, input: { prompt: 'cat' } }, ctx),
    ).rejects.toMatchObject({ code: 'cancelled', outcome: 'unknown', retryable: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('计费请求无产物时保留未知状态，SDK 不自动重试', async () => {
    const { ctx, fetch } = fakeContext([{ data: [] }])
    await expect(
      openaiAdapter.submit({ capability: 'image.generate', model, input: { prompt: 'cat' } }, ctx),
    ).rejects.toMatchObject({ code: 'unknown', outcome: 'unknown', retryable: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('GIF 参数、SVG MIME 与 token 用量', async () => {
    const built = await buildImageBody(
      model,
      {
        prompt: 'Looping cat',
        extra: {
          output_format: 'gif',
          complexity: 'low',
          frame_count: 16,
          frame_duration_ms: 150,
          moderation: 'auto',
          safety_identifier: 'hash',
        },
      },
      context(),
      'OpenAI',
    )
    expect(built.body).toMatchObject({
      output_format: 'gif',
      complexity: 'low',
      frame_count: 16,
      frame_duration_ms: 150,
    })
    const result = parseImageResponse(
      {
        data: [{ b64_json: 'AQ==' }],
        usage: { input_tokens: 2, output_tokens: 3 },
        svg_usage: { input_tokens: 4, output_tokens: 5 },
      },
      'svg',
    )
    expect(result).toMatchObject({
      state: 'succeeded',
      outputs: [{ mime: 'image/svg+xml', data: new Uint8Array([1]) }],
      usage: { images: 1, inputTokens: 6, outputTokens: 8 },
    })
    expect(parseImageResponse({ data: [{ b64_json: 'AQ==' }] }, 'gif')).toMatchObject({
      outputs: [{ mime: 'image/gif' }],
    })
  })

  it('参考图编辑保留指定尺寸、压缩和 markup', async () => {
    const built = await buildImageBody(
      model,
      {
        prompt: 'Recolor vase',
        references: [ref],
        width: 1536,
        height: 864,
        extra: {
          output_format: 'webp',
          output_compression: 70,
          markup: { file_id: 'file_overlay' },
        },
      },
      context(),
      'OpenAI',
    )
    expect(built).toMatchObject({
      edit: true,
      body: { size: '1536x864', output_compression: 70, markup: { file_id: 'file_overlay' } },
    })
    const explicit = await buildImageBody(
      'gpt-image-2.5-flare',
      { prompt: 'cat', extra: { size: '1536x864' } },
      context(),
      'OpenAI',
    )
    expect(explicit.body.size).toBe('1536x864')
  })

  it.each([
    { store: true },
    { previous_request_id: '  ' },
    { previous_request_id: 'x'.repeat(129) },
    { encrypted_edit_state: 'state' },
    { encrypted_edit_state: ' ', references: [ref] },
    { encrypted_edit_state: 'state', previous_request_id: 'req_1', references: [ref] },
    { encrypted_edit_state: 'state', references: [ref, ref, ref] },
    { encrypted_edit_state: 'state', references: [ref], markup: { file_id: 'file_1' } },
    { return_edit_state: true, count: 2 },
    { return_edit_state: true, output_format: 'svg' },
    { return_edit_state: true, output_format: 'gif' },
    { output_format: 'svg', count: 2 },
    { output_format: 'svg', references: [ref], count: 2 },
    { output_format: 'gif', references: [ref], output_compression: 20 },
    { size: '4096x1024' },
    { size: '2048x512' },
    { size: '512x512' },
    { size: '3840x2176' },
    { output_format: 'gif', frame_count: 17 },
    { frame_count: 9 },
    { svg: { model: 'gpt-6.1-sol' } },
    { complexity: 'invalid' },
    { output_compression: 20 },
    { output_format: 'jpeg', output_compression: 101 },
    { markup: { file_id: 'file_1' } },
    { references: [ref], markup: { file_id: 'file_1', image_url: 'https://example.com/x.png' } },
    { output_format: 'svg', background: 'transparent' },
    { stream: true },
    { size: '10x10' },
  ])('发送前拒绝不支持的格式组合 %j', async ({ count, references, ...extra }) => {
    await expect(
      buildImageBody(model, { prompt: 'cat', count, references, extra }, context(), 'OpenAI'),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('旧模型不接受新模型参数格式；声明尺寸上限对显式 size 同样生效', async () => {
    await expect(
      buildImageBody(
        'gpt-image-2.5-sunburst',
        { prompt: 'cat', extra: { output_format: 'gif' } },
        context(),
        'OpenAI',
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(
      buildImageBody(
        'gpt-image-2.5-sunburst',
        { prompt: 'cat', extra: { size: '4096x1024' } },
        context(),
        'OpenAI',
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('GIF 支持参考图但不接受蒙版，在读取素材前报错', async () => {
    const { ctx } = fakeContext()
    await expect(
      buildEditBody(
        model,
        { prompt: 'cat', image: ref, mask: ref, extra: { output_format: 'gif' } },
        ctx,
        'OpenAI',
        async () => {
          throw new Error('不应转换蒙版')
        },
      ),
    ).rejects.toMatchObject({ code: 'invalid_input', message: expect.stringMatching(/GIF.*蒙版/) })
  })

  it.each([
    { markup: { file_id: 'file_1' } },
    { encrypted_edit_state: 'state' },
    { return_edit_state: true },
  ])('蒙版编辑不能使用 %j', async (extra) => {
    await expect(
      buildEditBody(
        model,
        { prompt: 'cat', image: ref, mask: ref, extra },
        context(),
        'OpenAI',
        async (_ctx, { source, mask }) => ({ original: source, mask, width: 1, height: 1 }),
      ),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })

  it('空 base64 不会被当成成功', () => {
    expect(() => parseImageResponse({ data: [{ b64_json: '' }] }, 'png')).toThrow(
      expect.objectContaining({ outcome: 'unknown', retryable: false }),
    )
  })
})
