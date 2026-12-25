import { describe, expect, it } from 'vite-plus/test'
import { bailianAdapter } from '../src/index'
import { fakeContext } from './helpers'

const task = { output: { task_id: 't-1', task_status: 'PENDING' } }

function start(input: Record<string, unknown>, settings: object = { workspaceId: 'ws-1' }) {
  const fake = fakeContext([task])
  const ctx = {
    ...fake.ctx,
    settings,
    files: {
      read: async (ref: { assetId: string }) => ({
        data: new Uint8Array(ref.assetId === 'small.wav' ? 10 : 400 * 1024),
        mime: 'audio/x-wav',
        duration: 30,
      }),
    },
  }
  const result = bailianAdapter.submit(
    { capability: 'audio.music', model: 'happyshrimp-2.0', input } as never,
    ctx as never,
  )
  return { ...fake, result }
}

describe('HappyShrimp 音乐生成', () => {
  it('歌词和参考音频放 input，水印放 parameters，发到业务空间域名', async () => {
    const { result, calls } = start({
      prompt: '把音频1改编成民谣',
      extra: {
        lyrics: '[Verse]\n你好',
        title: '你好',
        ref_audios: [
          'https://x.test/a.mp3',
          { url: 'local.wav', tags: ['人声'], start_ms: 0, end_ms: 12000 },
        ],
        enable_aigc_watermark: false,
      },
    })
    await expect(result).resolves.toMatchObject({ state: 'pending', remoteId: 't-1' })
    const [call] = calls()
    expect(call!.url).toBe(
      'https://ws-1.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/music-generation/music-synthesis',
    )
    expect(call!.headers).toMatchObject({ 'X-DashScope-Async': 'enable' })
    expect(call!.body).toEqual({
      model: 'happyshrimp-2.0',
      input: {
        prompt: '把音频1改编成民谣',
        lyrics: '[Verse]\n你好',
        title: '你好',
        ref_audios: [
          { url: 'https://x.test/a.mp3' },
          {
            url: expect.stringMatching(/^data:audio\/wav;base64,/),
            tags: ['人声'],
            start_ms: 0,
            end_ms: 12000,
          },
        ],
      },
      parameters: { enable_aigc_watermark: false },
    })
  })

  it('只有提示词时不发多余字段', async () => {
    const { result, body } = start({ prompt: '钢琴小品' })
    await result
    expect(body()).toEqual({ model: 'happyshrimp-2.0', input: { prompt: '钢琴小品' } })
  })

  it.each([
    [{ prompt: ' ' }],
    [{ prompt: '字'.repeat(5001) }],
    [{ prompt: '歌', duration: 30 }],
    [{ prompt: '歌', extra: { title: '名'.repeat(51) } }],
    [{ prompt: '歌', extra: { ref_audios: Array(4).fill('https://x.test/a.mp3') } }],
    [{ prompt: '歌', extra: { ref_audios: [{ url: 'https://x.test/a.mp3', start_ms: 1 }] } }],
    [
      {
        prompt: '歌',
        extra: { ref_audios: [{ url: 'https://x.test/a.mp3', start_ms: 5, end_ms: 5 }] },
      },
    ],
    [{ prompt: '歌', extra: { ref_audios: ['oss://dir/a.mp3'] } }],
    [{ prompt: '歌', extra: { ref_audios: ['small.wav'] } }],
  ])('提交前拒绝 %#', async (input) => {
    const { result, fetch } = start(input)
    await expect(result).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('公共域名上提交前报错，不提示改用套餐', async () => {
    const { result, fetch } = start({ prompt: '歌' }, {})
    await expect(result).rejects.toThrow(/业务空间专属域名(?!.*bailian-plan)/)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('结果给出 MP3，歌词和 WAV 链接放在 JSON 里', async () => {
    const { ctx } = fakeContext([
      {
        output: {
          task_status: 'SUCCEEDED',
          audio_url: 'https://x.test/song.mp3',
          raw_audio_url: 'https://x.test/song.wav',
          title: '你好',
        },
        usage: { song_count: 1, output_audio_duration: 61.2 },
      },
    ])
    await expect(bailianAdapter.poll!('t-1', ctx)).resolves.toMatchObject({
      state: 'succeeded',
      outputs: [
        { type: 'file', kind: 'audio', mime: 'audio/mpeg', name: 'bailian.mp3' },
        { type: 'json', value: { title: '你好', raw_audio_url: 'https://x.test/song.wav' } },
      ],
      usage: { seconds: 61.2 },
    })
  })
})
