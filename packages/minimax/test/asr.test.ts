import { describe, expect, it } from 'vite-plus/test'
import { minimaxAdapter } from '../src/index'
import { fakeContext, hostContext } from './helpers'

const request = (input: Record<string, unknown> = {}) => ({
  capability: 'audio.transcribe' as const,
  model: 'minimax:asr-1.0',
  input: { audio: { assetId: 'a', kind: 'audio' as const }, ...input },
})

describe('MiniMax 语音识别', () => {
  it('multipart 上传音频，语种走请求头，返回全文、分段和时长', async () => {
    const { ctx, calls } = fakeContext([
      {
        text: '你好。再见。',
        duration: 3.5,
        n_speakers: 2,
        segments: [
          { id: 0, start: 0.1, end: 1.2, speaker: 'S1', text: '你好。' },
          { id: 1, start: 2, end: 3.1, speaker: 'S2', text: '再见。' },
        ],
      },
    ])
    const result = await minimaxAdapter.submit(
      request({ language: 'zh', extra: { timestamp_level: 'word' } }),
      ctx,
    )
    expect(result).toEqual({
      state: 'succeeded',
      outputs: [
        { type: 'text', text: '你好。再见。' },
        {
          type: 'json',
          value: {
            segments: [
              { start: 0.1, end: 1.2, speaker: 'S1', text: '你好。' },
              { start: 2, end: 3.1, speaker: 'S2', text: '再见。' },
            ],
          },
        },
      ],
      usage: { seconds: 3.5 },
    })
    const [call] = calls()
    expect(call!.url).toBe('https://api.minimax.cn/v1/speech_to_text')
    expect(call!.headers).toMatchObject({ language: 'zh' })
    expect(call!.headers).not.toHaveProperty('Content-Type')
    const form = call!.rawBody as FormData
    expect(form.get('model')).toBe('asr-1.0')
    expect(form.get('response_format')).toBe('verbose_json')
    expect(form.get('timestamp_level')).toBe('word')
    expect((form.get('file') as File).name).toBe('audio.mp3')
  })

  it('格式、时长、大小和时间戳粒度不合规时不上传', async () => {
    const cases = [
      hostContext([], { mime: 'audio/pcm' }),
      hostContext([], { mime: 'audio/wav', duration: 501 }),
      fakeContext([], { data: new Uint8Array(50 * 1024 * 1024 + 1) }),
      fakeContext([], { data: new Uint8Array() }),
    ]
    for (const { ctx, fetch } of cases) {
      await expect(minimaxAdapter.submit(request(), ctx)).rejects.toMatchObject({
        code: 'invalid_input',
      })
      expect(fetch).not.toHaveBeenCalled()
    }
    const { ctx } = fakeContext([])
    await expect(
      minimaxAdapter.submit(request({ extra: { timestamp_level: 'char' } }), ctx),
    ).rejects.toMatchObject({ code: 'invalid_input' })
  })
})
