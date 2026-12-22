import { describe, expect, it } from 'vite-plus/test'
import { bailianAdapter } from '../src/index'
import { fakeContext } from './helpers'

const settings = { workspaceId: 'ws-1', region: 'cn-beijing' }
const task = { output: { task_id: 'hw-1' } }
const video = (model: string, input: Record<string, unknown> = {}) => ({
  capability: 'video.generate' as const,
  model,
  input: { prompt: '海浪', ...input },
})

describe('HappyWan 按量渠道', () => {
  it.each(['happywan', 'bailian:happywan', 'happywan-prime'])(
    '%s 用按量密钥走业务空间专属域名',
    async (model) => {
      const { ctx, calls } = fakeContext([task], {
        secrets: { BAILIAN_API_KEY: 'metered' },
        settings,
      })
      await expect(
        bailianAdapter.submit(video(model, { duration: 2, resolution: '480P' }), ctx),
      ).resolves.toMatchObject({ state: 'pending', remoteId: 'hw-1' })
      expect(calls()).toMatchObject([
        {
          url: 'https://ws-1.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis',
          headers: { Authorization: 'Bearer metered', 'X-DashScope-Async': 'enable' },
          body: {
            model: model.replace('bailian:', ''),
            parameters: { resolution: '480P', duration: 2 },
          },
        },
      ])
    },
  )

  it('没有业务空间域名时，不上传素材、不提交，说明要填什么', async () => {
    for (const region of ['cn-beijing', 'ap-southeast-1']) {
      const { ctx, fetch } = fakeContext([], { settings: { region } })
      await expect(
        bailianAdapter.submit(
          video('happywan', { firstFrame: { kind: 'image', assetId: 'a' } }),
          ctx,
        ),
      ).rejects.toMatchObject({
        code: 'invalid_input',
        message: expect.stringContaining('业务空间 ID'),
      })
      expect(fetch).not.toHaveBeenCalled()
    }
  })

  it('4K 只有优速版支持；HDR 要求 4K，4K 不能输出 mov', async () => {
    const { ctx, body } = fakeContext([task], { settings })
    await bailianAdapter.submit(
      video('happywan-prime', { resolution: '4K', extra: { dynamic_range: 'hdr' } }),
      ctx,
    )
    expect(body().parameters).toMatchObject({ resolution: '4K', dynamic_range: 'hdr' })
    const bad = fakeContext([], { settings })
    for (const request of [
      video('happywan', { resolution: '4K' }),
      video('happywan-prime', { extra: { dynamic_range: 'hdr' } }),
      video('happywan-prime', { resolution: '4K', extra: { output_format: 'mov' } }),
    ])
      await expect(bailianAdapter.submit(request, bad.ctx)).rejects.toMatchObject({
        code: 'invalid_input',
      })
    expect(bad.fetch).not.toHaveBeenCalled()
  })
})

it('决策模型在按量渠道用按量密钥和当前域名', async () => {
  const response = { answers: { a: { noul: true } } }
  const { ctx, calls } = fakeContext([response], {
    secrets: { BAILIAN_API_KEY: 'metered' },
    settings,
  })
  const params = { state: '测试', questions: { a: { type: 'noul', instructions: '是中文吗' } } }
  await expect(bailianAdapter.native!('decision', params, ctx)).resolves.toEqual(response)
  expect(calls()).toMatchObject([
    {
      url: 'https://ws-1.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/systemone',
      headers: { Authorization: 'Bearer metered' },
      body: { model: 'decision-model', ...params },
    },
  ])
  await expect(
    bailianAdapter.native!('decision', { ...params, model: 'qwen4-max' }, ctx),
  ).rejects.toMatchObject({ code: 'invalid_input' })
})
