import { describe, expect, it } from 'vite-plus/test'
import { ProviderError } from '@modelbay/core'
import { createDoubaoAdapter } from '../src/adapter'
import { all } from '../src/models/index'
import {
  buildSpeech3Request,
  buildSpeechRequest,
  decodeSpeech3Stream,
  customVoiceId,
  decodeAudioStream,
  parseResponseBody,
  pcmWav,
  resolveSpeechSettings,
  speechSettings,
  synthesizeSpeech,
  text,
  TTS_VOICES,
  type SpeechSettings,
} from '../src/speech'
import { fakeContext, fixture, fixtureReply } from './helpers'

const settings: SpeechSettings = {
  voice: 'zh_female_vv_uranus_bigtts',
  format: 'mp3',
  sampleRate: '24000',
  speed: 1,
}

describe('speechSettings / resolveSpeechSettings / TTS_VOICES', () => {
  it('exposes .shape and applies defaults', () => {
    expect(Object.keys(speechSettings.shape)).toEqual(['voice', 'format', 'sampleRate', 'speed'])
    expect(speechSettings.parse({})).toEqual(settings)
    expect(speechSettings.parse({ format: 'wav' }).format).toBe('wav')
  })
  it('accepts every official TTS sample rate and rejects others', () => {
    for (const rate of ['8000', '16000', '22050', '24000', '32000', '44100', '48000'])
      expect(speechSettings.parse({ sampleRate: rate }).sampleRate).toBe(rate)
    expect(speechSettings.safeParse({ sampleRate: '12000' }).success).toBe(false)
    const built = buildSpeechRequest(
      'seed-tts-2.0',
      { text: 'hi' },
      { ...settings, sampleRate: '44100' },
    )
    expect((built.body.req_params as { audio_params: unknown }).audio_params).toMatchObject({
      sample_rate: 44100,
    })
  })
  it('resolves overrides and host-managed secrets', () => {
    const plain = fakeContext().ctx
    expect(resolveSpeechSettings(plain)).toEqual(settings)
    expect(resolveSpeechSettings(plain, { format: 'wav' }).format).toBe('wav')
    const configured = fakeContext([], {
      secrets: {
        VOLC_SPEECH_API_KEY: 'k',
        VOLC_SPEECH_VOICE: 'zh_male_m191_uranus_bigtts',
        VOLC_SPEECH_FORMAT: 'wav',
      },
    }).ctx
    expect(resolveSpeechSettings(configured)).toMatchObject({
      voice: 'zh_male_m191_uranus_bigtts',
      format: 'wav',
    })
  })
  it('TTS_VOICES is exported for the ark package', () => {
    expect(TTS_VOICES.length).toBeGreaterThan(10)
    expect(TTS_VOICES[0]).toMatchObject({ id: 'zh_female_vv_uranus_bigtts', gender: 'female' })
    expect(TTS_VOICES.every((voice) => typeof voice.id === 'string' && voice.title)).toBe(true)
  })
})

describe('text / customVoiceId', () => {
  it('text validates length', () => {
    expect(text('hi', 'Text')).toBe('hi')
    expect(() => text('', 'Text')).toThrow(ProviderError)
    expect(() => text('x'.repeat(3001), 'Text')).toThrow(ProviderError)
  })
  it('customVoiceId recognises custom ids but not presets/slots', () => {
    expect(customVoiceId('MyCustomVoice_1')).toBe(true)
    expect(customVoiceId('S_slot')).toBe(false)
    expect(customVoiceId('zh_female_vv_uranus_bigtts')).toBe(false)
  })
})

describe('buildSpeechRequest', () => {
  it('builds the recorded unidirectional request', () => {
    const built = buildSpeechRequest('seed-tts-2.0', { text: '你好' }, settings)
    expect(built.path).toBe('/api/v3/tts/unidirectional')
    expect(built.resource).toBe('seed-tts-2.0')
    expect(built.body).toEqual(fixture('tts-success').request.body)
  })
  it('uses the plan endpoint and rejects custom voices in plan mode', () => {
    expect(buildSpeechRequest('seed-tts-2.0', { text: '你好' }, settings, true).path).toBe(
      '/api/v3/plan/tts/unidirectional',
    )
    expect(() =>
      buildSpeechRequest('seed-tts-2.0', { text: '你好', voice: 'S_slot' }, settings, true),
    ).toThrow(ProviderError)
  })
  it('selects the clone resource for custom voices', () => {
    expect(
      buildSpeechRequest('seed-icl-2.0', { text: '你好', voice: 'MyCustomVoice_1' }, settings)
        .resource,
    ).toBe('seed-icl-2.0')
    expect(() => buildSpeechRequest('seed-icl-2.0', { text: '你好' }, settings)).toThrow(
      ProviderError,
    )
  })
  it('validates speed and includes instruction in additions', () => {
    expect(() => buildSpeechRequest('seed-tts-2.0', { text: 'hi', speed: 3 }, settings)).toThrow(
      ProviderError,
    )
    const built = buildSpeechRequest('seed-tts-2.0', { text: 'hi', instruction: '温柔' }, settings)
    expect((built.body.req_params as Record<string, unknown>).additions).toBe(
      JSON.stringify({ context_texts: ['温柔'] }),
    )
  })
})

describe('decodeAudioStream / pcmWav / parseResponseBody', () => {
  const ctx = fakeContext().ctx
  it('decodes chunked base64 audio and requires the end marker', () => {
    const raw = fixture('tts-success').response.text!
    expect([...decodeAudioStream(raw, 'data', ctx, settings, true)]).toEqual([1, 2, 3])
    expect(() =>
      decodeAudioStream('{"code":0,"data":"AQID"}', 'data', ctx, settings, true),
    ).toThrow(ProviderError)
  })
  it('rejects invalid base64 and packet errors', () => {
    expect(() => decodeAudioStream('{"code":0,"data":"!!!"}', 'data', ctx, settings)).toThrow(
      ProviderError,
    )
    expect(() =>
      decodeAudioStream('{"code":45000001,"message":"bad"}', 'data', ctx, settings),
    ).toThrow(ProviderError)
    expect(() => decodeAudioStream('{"code":0}', 'data', ctx, settings)).toThrow(ProviderError)
  })
  it('wraps PCM in a RIFF/WAVE container for wav format', () => {
    const wav = decodeAudioStream(
      '{"code":20000000,"data":"AQIDBA=="}',
      'data',
      ctx,
      { ...settings, format: 'wav' },
      true,
    )
    expect(wav.length).toBe(48)
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...wav.subarray(8, 12))).toBe('WAVE')
    expect(() => pcmWav(new Uint8Array([1]), 24000)).toThrow(ProviderError)
  })
  it('parseResponseBody unwraps data and rejects business codes', () => {
    expect(parseResponseBody('{"code":0,"data":{"status":2}}', ctx)).toEqual({ status: 2 })
    expect(() => parseResponseBody('{"header":{"code":45000001,"message":"bad"}}', ctx)).toThrow(
      ProviderError,
    )
    expect(() => parseResponseBody('not-json', ctx)).toThrow(ProviderError)
  })
})

describe('synthesizeSpeech (the ark-facing export)', () => {
  it.each(['submit', 'synthesizeSpeech'])(
    '%s builds the recorded request and returns a file output',
    async (entry) => {
      const f = fixture('tts-success')
      const { ctx, calls } = fakeContext([fixtureReply(f)])
      const model = 'seed-tts-2.0'
      const input = { text: '你好' }
      const result =
        entry === 'submit'
          ? await createDoubaoAdapter(all).submit({ capability: 'audio.speech', model, input }, ctx)
          : await synthesizeSpeech(model, input, ctx)
      expect(calls()[0]?.url).toBe(f.request.url)
      expect(calls()[0]?.body).toEqual(f.request.body)
      expect(result.state).toBe('succeeded')
      expect(result.state === 'succeeded' && result.outputs[0]).toMatchObject({
        type: 'file',
        kind: 'audio',
        mime: 'audio/mpeg',
      })
      expect([
        ...(result.state === 'succeeded' ? (result.outputs[0] as { data: Uint8Array }).data : []),
      ]).toEqual([1, 2, 3])
    },
  )
  it('uses the plan endpoint when plan=true', async () => {
    const { ctx, calls } = fakeContext([fixtureReply(fixture('tts-success'))])
    await synthesizeSpeech('seed-tts-2.0', { text: '你好' }, ctx, true)
    expect(calls()[0]?.url).toContain('/api/v3/plan/tts/unidirectional')
  })
})

describe('TTS 3.0', () => {
  const jsonl = (...lines: object[]) => lines.map((line) => JSON.stringify(line)).join('\n')
  const closed = { event: 'final', is_final: true, reason: 'TTS_STREAM_FINAL_REASON_CLOSED' }
  it('用 canonical ID 提交时走 3.0 域名，音色放在路径里', async () => {
    const reply = new Response(
      jsonl(
        { event: 'ready', session_id: 's' },
        { event: 'audio', audio: 'AQI=' },
        { event: 'audio', audio: 'Aw==' },
        closed,
      ),
      { status: 200 },
    )
    const { ctx, calls } = fakeContext([reply])
    const result = await createDoubaoAdapter(all).submit(
      {
        capability: 'audio.speech',
        model: 'doubao/seed-tts-3.0',
        input: { text: '你好', instruction: '温柔自然', speed: 1.2 },
      },
      ctx,
    )
    const call = calls()[0]!
    expect(call.url).toBe(
      'https://voice.cn-beijing.volces.com/api/v3/text-to-speech/multi_female_tuanzi_v3_uranus_bigtts/streaming',
    )
    expect(call.headers?.['X-Request-Id']).toBeTruthy()
    expect(call.headers?.['X-Api-Request-Id']).toBeUndefined()
    expect(call.headers?.['X-Api-Resource-Id']).toBeUndefined()
    expect(call.body).toEqual({
      text: '你好',
      model_id: 'doubao-seed-tts-3.0',
      output_format: { format: 'mp3', sample_rate: 24000 },
      voice_settings: { speed: 1.2, instructions: ['温柔自然'] },
    })
    expect([
      ...(result.state === 'succeeded' ? (result.outputs[0] as { data: Uint8Array }).data : []),
    ]).toEqual([1, 2, 3])
  })
  it('显式音色原样传，wav 用 pcm 请求再封装', () => {
    const built = buildSpeech3Request(
      { text: 'hi', voice: 'multi_male_jamie_v3_uranus_bigtts' },
      { ...settings, format: 'wav', sampleRate: '16000' },
    )
    expect(built.path).toBe('/api/v3/text-to-speech/multi_male_jamie_v3_uranus_bigtts/streaming')
    expect(built.body.output_format).toEqual({ format: 'pcm', sample_rate: 16000 })
    const wav = decodeSpeech3Stream(
      jsonl({ event: 'audio', audio: 'AAA=' }, closed),
      fakeContext().ctx,
      { ...settings, format: 'wav', sampleRate: '16000' },
    )
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF')
  })
  it('收到音频后，仍须等到会话明确结束', () => {
    const { ctx } = fakeContext()
    const partial = jsonl(
      { event: 'audio', audio: 'AQI=' },
      { ...closed, reason: 'TTS_STREAM_FINAL_REASON_FLUSHED' },
    )
    expect(() => decodeSpeech3Stream(partial, ctx, settings)).toThrow('合成完成标记')
  })
  it('error 事件和 HTTP 错误正文都转成 ProviderError', async () => {
    const { ctx } = fakeContext()
    expect(() =>
      decodeSpeech3Stream(
        jsonl({ event: 'error', error: { code: 'validation_error', message: 'bad text' } }),
        ctx,
        settings,
      ),
    ).toThrow(ProviderError)
    expect(() =>
      decodeSpeech3Stream(jsonl({ event: 'audio', audio: 'AQI=' }), ctx, settings),
    ).toThrow('合成完成标记')
    const forbidden = new Response(
      jsonl({
        event: 'error',
        error: {
          type: 'authorization_error',
          code: 'forbidden',
          message: 'requested resource not granted',
        },
      }),
      { status: 403 },
    )
    const failing = fakeContext([forbidden])
    await expect(
      synthesizeSpeech('doubao-seed-tts-3.0', { text: '你好' }, failing.ctx),
    ).rejects.toMatchObject({ code: 'auth' })
  })
  it('只配了旧版 APP ID 时直接报鉴权错误', async () => {
    const { ctx } = fakeContext([], { secrets: { DOUBAO_APP_ID: 'a', DOUBAO_ACCESS_TOKEN: 't' } })
    await expect(
      synthesizeSpeech('doubao-seed-tts-3.0', { text: '你好' }, ctx),
    ).rejects.toMatchObject({ code: 'auth' })
  })
})

describe('speechSettings 表单元信息', () => {
  it('voice / format / sampleRate / speed 都带中文 title', async () => {
    const { speechSettings } = await import('../src/speech')
    const titles = Object.fromEntries(
      Object.entries(speechSettings.shape).map(([key, field]) => [key, field.meta()?.title]),
    )
    expect(titles).toEqual({
      voice: '默认音色 ID',
      format: '音频格式',
      sampleRate: '采样率',
      speed: '语速',
    })
  })

  it('omit speed 后仍保留其余字段的 title 与默认值', async () => {
    const { speechSettings } = await import('../src/speech')
    const form = speechSettings.omit({ speed: true })
    expect(Object.keys(form.shape)).toEqual(['voice', 'format', 'sampleRate'])
    expect(form.shape.voice.meta()?.title).toBe('默认音色 ID')
    expect(form.parse({})).toEqual({
      voice: 'zh_female_vv_uranus_bigtts',
      format: 'mp3',
      sampleRate: '24000',
    })
  })
})
