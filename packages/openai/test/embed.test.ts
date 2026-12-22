import { describe, expect, it } from 'vite-plus/test'
import { openaiAdapter, openaiCompatibleAdapter } from '../src/index'
import { fakeContext } from './helpers'

const reply = {
  object: 'list',
  model: 'text-embedding-3-small',
  data: [
    { object: 'embedding', index: 0, embedding: [0.1, 0.2] },
    { object: 'embedding', index: 1, embedding: [0.3, 0.4] },
  ],
  usage: { prompt_tokens: 4, total_tokens: 4 },
}
const request = (input: Record<string, unknown>, model = 'text-embedding-3-small') =>
  ({ capability: 'text.embed', model, input }) as never

describe('text.embed', () => {
  it('发到 /embeddings，保留 index 和用量', async () => {
    const { ctx, calls } = fakeContext([reply])
    await expect(
      openaiAdapter.submit(request({ input: ['猫', '狗'], extra: { dimensions: 2 } }), ctx),
    ).resolves.toMatchObject({
      state: 'succeeded',
      outputs: [
        {
          type: 'json',
          value: {
            model: 'text-embedding-3-small',
            data: [
              { index: 0, embedding: [0.1, 0.2] },
              { index: 1, embedding: [0.3, 0.4] },
            ],
          },
        },
      ],
      usage: { inputTokens: 4 },
    })
    expect(calls()).toMatchObject([
      {
        url: 'https://api.openai.com/v1/embeddings',
        body: { model: 'text-embedding-3-small', input: ['猫', '狗'], dimensions: 2 },
      },
    ])
  })

  it.each([
    [{ input: [] }],
    [{ input: ['猫', ''] }],
    [{ input: Array.from({ length: 2049 }, () => 'a') }],
    [{ input: ['猫'], extra: { dimensions: 3072 } }],
    [{ input: ['猫'], extra: { encoding_format: 'base64' } }],
  ])('提交前拒绝无效输入', async (input) => {
    const { ctx, fetch } = fakeContext([])
    await expect(openaiAdapter.submit(request(input), ctx)).rejects.toMatchObject({
      code: 'invalid_input',
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('兼容渠道没有这个能力', async () => {
    const { ctx } = fakeContext([])
    await expect(
      openaiCompatibleAdapter.submit(request({ input: ['猫'] }), ctx),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })
})
