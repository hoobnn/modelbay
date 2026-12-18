import { createModelbay } from 'modelbay'
import { expect, it, vi } from 'vite-plus/test'
import { parseCommand, runCli } from '../src/commands'
import { createCliDeps } from '../src/deps'

const args = [
  'generate',
  '--native',
  'audio-generation',
  '--model',
  'ark:doubao-seed-audio-1-5-261128',
]

it('原生音频命令经过 SDK，保留每条音轨的类型和用量', async () => {
  const io = { stdout: vi.fn(), stderr: vi.fn() }
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      content: {
        audios: [
          { url: 'https://example.volces.com/a.wav', type: 'speaker' },
          { url: 'https://example.volces.com/b.wav', type: 'bgm' },
        ],
      },
      usage: { duration_ms: 8000 },
    }),
  )
  const deps = createCliDeps(createModelbay({ secrets: { ARK_API_KEY: 'test' }, fetch }))
  const params = { prompt: '分离人声与音乐', separate_audio: 'https://example.com/track.wav' }
  expect(await runCli([...args, '--params', JSON.stringify(params)], io, deps)).toBe(0)
  expect(fetch).toHaveBeenCalledOnce()
  expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).content[1].role).toBe('separate_audio')
  expect(JSON.parse(io.stdout.mock.calls[0]![0])).toMatchObject({
    outputs: [{ role: 'speaker' }, { role: 'bgm' }, { type: 'json' }],
    usage: { seconds: 8 },
  })
  expect(io.stderr).not.toHaveBeenCalled()
  expect(await runCli([...args, '--params={}'], io, deps)).toBe(1)
  expect(io.stderr).toHaveBeenCalledWith(expect.stringContaining('prompt'))
  expect(fetch).toHaveBeenCalledOnce()
})

it('拒绝错误 JSON、模型覆盖、混合参数和非音频操作', () => {
  for (const params of ['[1]', 'null', 'bad', '{"model":"override"}'])
    expect(parseCommand([...args, '--params', params]).kind).toBe('error')
  for (const argv of [
    args,
    [...args, '--params={}', '--prompt', 'p'],
    ['generate', '--native', 'raw-request', '--model', 'x', '--params={}'],
    ['generate', '--native', 'audio-generation', '--params={}'],
  ])
    expect(parseCommand(argv).kind).toBe('error')
})
