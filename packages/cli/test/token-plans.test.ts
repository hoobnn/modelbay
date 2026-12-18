import { createModelbay } from 'modelbay'
import { expect, it, vi } from 'vite-plus/test'
import { parseCommand, runCli } from '../src/commands'
import { createCliDeps } from '../src/deps'

it('CLI 复用 SDK 的套餐鉴权、决策与多模态输入', async () => {
  const io = { stdout: vi.fn(), stderr: vi.fn() }
  const fetch = vi.fn<typeof globalThis.fetch>()
  const sdk = createModelbay({
    fetch,
    secrets: {
      BAILIAN_API_KEY: 'payg',
      BAILIAN_TOKEN_PLAN_API_KEY: 'plan1',
      QWEN_TOKEN_PLAN_API_KEY: 'plan2',
    },
  })
  const deps = createCliDeps(sdk)
  fetch.mockResolvedValueOnce(Response.json({ answers: { result: { noul: 0.8 } } }))
  const params = {
    state: ['你好'],
    questions: { result: { type: 'noul', instructions: '是问候吗' } },
  }
  expect(
    await runCli(
      [
        'generate',
        '--model',
        'qwen-plan:decision-model',
        '--native',
        'decision',
        '--params',
        JSON.stringify(params),
      ],
      io,
      deps,
    ),
  ).toBe(0)
  expect(io.stdout).toHaveBeenCalledWith('{"answers":{"result":{"noul":0.8}}}\n')
  fetch.mockResolvedValueOnce(Response.json({ output: { text: '你好' } }))
  expect(
    await runCli(
      [
        'generate',
        '--model',
        'bailian-plan:qwen-audio-3.0-asr-flash',
        '--capability',
        'audio.transcribe',
        '--input',
        JSON.stringify({ audio: { kind: 'audio', assetId: 'https://example.com/a.wav' } }),
      ],
      io,
      deps,
    ),
  ).toBe(0)
  expect(io.stdout).toHaveBeenCalledWith('你好\n')
  fetch.mockResolvedValueOnce(
    Response.json({ output: { audio: { url: 'https://example.com/tts.wav' } } }),
  )
  expect(
    await runCli(
      [
        'generate',
        '--model',
        'qwen-plan:qwen-audio-3.0-tts-plus',
        '--capability',
        'audio.speech',
        '--input',
        JSON.stringify({ text: '你好', voice: 'longanhuan_v3.6' }),
      ],
      io,
      deps,
    ),
  ).toBe(0)
  expect(io.stdout).toHaveBeenCalledWith('https://example.com/tts.wav\n')
  expect(
    fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization')),
  ).toEqual(['Bearer plan2', 'Bearer plan1', 'Bearer plan2'])
  expect(await runCli(['models', 'qwen-plan'], io, deps)).toBe(0)
  const catalog = io.stdout.mock.calls.at(-1)?.[0]
  expect(catalog).toContain('native:decision')
  expect(catalog).toContain('session:realtime-voice')
  expect(catalog).toContain('team-only')
  expect(io.stderr).not.toHaveBeenCalled()
})

it('输入 JSON 不能混用其他入口或覆盖显式模型', () => {
  const args = ['generate', '--capability', 'audio.speech', '--input']
  expect(parseCommand([...args, '{}']).kind).toBe('error')
  for (const value of ['{', 'null', '[]', '{"model":"override"}'])
    expect(parseCommand([...args, value, '--model', 'x']).kind).toBe('error')
  expect(parseCommand([...args, '{}', '--model', 'x', '--prompt', 'p']).kind).toBe('error')
})
