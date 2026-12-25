# @modelbay/bailian

> Internal workspace package, not published to npm. Install `modelbay` and import these exports from `modelbay/bailian` (Node-only helpers: `modelbay/bailian/node`).

Alibaba Bailian / DashScope adapter for [Modelbay](../../README.md). MIT licensed.

```ts
import { bailianAdapter } from 'modelbay/bailian'
import { createAdapterContext } from 'modelbay'

const ctx = createAdapterContext({ secrets: { BAILIAN_API_KEY: '...' } })
const result = await bailianAdapter.submit(
  { capability: 'text.chat', model: 'qwen4-max', input: { messages: [{ role: 'user', content: 'Hi' }] } },
  ctx,
)
```

The adapter reads credentials from `ctx.secret` and uses `ctx.fetch` for HTTP.
Inline assets require `ctx.files` or `ctx.assets`. The canonical API key name is
`BAILIAN_API_KEY` (injected by the `modelbay` entry / CLI); `DASHSCOPE_API_KEY` is
accepted as an alias so hosts using the upstream name keep working.
`BAILIAN_BASE_URL` / `DASHSCOPE_BASE_URL` (default `https://dashscope.aliyuncs.com`) and
`BAILIAN_POLL_INTERVAL_MS` / `DASHSCOPE_POLL_INTERVAL_MS` (default `10000`) may be
supplied through `ctx.secret` as host-managed configuration. No key is stored, and
no `console.*` is emitted.

## Token Plan

Use the channel that issued your subscription key. Both channels are part of the
`bailian` platform. Each uses its own credential and fixed endpoint, including
when polling a video job. A missing key fails before submission.

| Channel        | Environment variable         | API origin                                        |
| -------------- | ---------------------------- | ------------------------------------------------- |
| `bailian-plan` | `BAILIAN_TOKEN_PLAN_API_KEY` | `https://token-plan.cn-beijing.maas.aliyuncs.com` |
| `qwen-plan`    | `QWEN_TOKEN_PLAN_API_KEY`    | `https://token-plan.maas.qianwenaiapi.com`        |

[Alibaba Cloud Bailian](https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-overview)
and the [Qwen AI Platform](https://platform.qianwenai.com/docs/token-plan/overview)
both offer `qwen4-35b-a3b` on personal and team plans.
`ChannelRef.teamOnly` marks models exclusive to team plans. A key alone does
not identify its tier. Both channels set `agentOnly`. Use them interactively
inside coding or agent tools according to the
[Bailian](https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-permissions-and-usage)
and [Qwen](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)
usage policies. Hosts decide which models to expose.

Qwen's [personal](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)
and [team](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)
subscriptions both use China (Beijing) only. The other regions listed on
[individual model pages](https://platform.qianwenai.com/docs/models/deepseek-v4-flash-0731)
do not change the endpoint or service region for `qwen-plan:`.

| Operation                   | Example model ID after the channel prefix | Input                                                                           |
| --------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| `text.chat`                 | `auto` or `qwen4-max`                     | `messages`. Automatic routing excludes forced tool choice and thinking budgets. |
| `image.generate`            | `qwen-image-3.0-pro`                      | `prompt` and optional image references                                          |
| `video.generate`            | `wan3.0-video`, `happywan`                | Prompt, frames or reference media. Poll the task on its original channel.       |
| `audio.speech`              | `qwen-audio-3.0-tts-plus`                 | Explicit model, `text` and `voice` such as `longanhuan_v3.6`                    |
| `audio.transcribe`          | `qwen-audio-3.0-asr-flash`                | `audio` reference. Set `extra.format` when a URL has no extension.              |
| `native`, op `decision`     | `decision-model`                          | `state` and named `questions`, with optional images                             |
| `openTokenPlanVoiceSession` | `qwen-audio-3.0-realtime-plus`            | WebSocket session in `modelbay/bailian/node`                                    |

`createBailianPlanAdapter(models)` and `createQwenPlanAdapter(models)` are
available to hosts that inject adapters. For the default SDK, pass an explicit
channel prefix to `generate` or `native`.

```ts
import { createModelbay } from 'modelbay'

const mb = createModelbay()
const clip = await mb.generate({
  capability: 'video.generate',
  model: 'bailian-plan:happywan',
  input: {
    prompt: '继续向前移动镜头，逐渐露出远处的山峰',
    references: [{ kind: 'video', assetId: 'https://example.com/shot.mp4' }],
    duration: 4,
    extra: { reference_task_type: 'extend' },
  },
})
```

For [HappyWan](https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-video-generation),
use `auto` for text or frames. Send reference media separately from frames.
`edit` requires a video, adaptive ratio and automatic duration (`-1`).
`extend` accepts only videos and uses adaptive ratio. Omitting the ratio and
duration uses the service defaults. Public media URLs pass through directly.

### HappyWan and decisions without a subscription

`happywan`, `happywan-prime` and `decision-model` are also available with a
pay-as-you-go key through the `bailian` channel. `decision-model` needs a
workspace host: set `ctx.settings.workspaceId` (with `region`), or
`BAILIAN_BASE_URL=https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com`. The adapter
rejects `dashscope.aliyuncs.com` for it before sending a request. `happywan-prime`
adds `4K` (mp4 only) and `extra.dynamic_range: 'hdr'` at 4K.

### Real-time voice

Install the optional `ws` peer and open a dedicated session from an interactive
Node host. Send 16 kHz mono PCM16 and play incoming frames as 24 kHz mono PCM16.
The server detects turns. `onEvent` receives transcripts and other events.
Close the session to release the connection and reject pending reads.

```ts
import { openTokenPlanVoiceSession } from 'modelbay/bailian/node'

const session = await openTokenPlanVoiceSession({
  channel: 'qwen-plan',
  instructions: '请简短回答。',
  signal: player.signal, // The host aborts when the user stops playback.
})
// The host supplies a microphone callback and a PCM player.
const stop = microphone.onFrame((pcm16) => session.send(pcm16))
try {
  while (player.running) await player.play(await session.receive())
} finally {
  stop()
  session.close()
}
```

## Third-party image and video models

The `bailian` channel also resells Kling, PixVerse, Vidu and MiniMax models. Their IDs
include the vendor, such as `bailian:kling/kling-v4-video-generation`. Run
`modelbay models bailian` for the full list. Each vendor has to be activated once in
the Bailian console. Until then Bailian accepts the task and fails it afterwards. The
adapter reports this as an `auth` error that names the fix.

- Every request is an asynchronous task, images included. Use `poll` for the result.
- HTTP(S) media URLs are sent as they are. Other assets go through Bailian's temporary
  storage. The vendor pages only document HTTP(S) URLs, so prefer those in production.
- Refer to media as `@image1`, `@video1` or `@audio1` in video prompts. The adapter
  rewrites them to each vendor's notation.
- `kling/kling-v4-omni-reference-video-generation` edits the first reference video when
  `extra.reference_task_type` is `'edit'`. Kling 4.0 always generates sound. The
  `kling-v4-flash` variant can keep the source audio with `extra.keep_original_sound`.
- `kling/kling-v4.5-preview-video-generation` renders a cheaper draft at `480P`. The result
  carries a `draft_id`. Pass it back as `extra.draft_id` within 14 days, without a prompt or
  media, to get the 1080P version. Each step is billed.
- `kling/kling-v4-long-image-generation` needs `extra.skill`: `'ecommerce'` with 1–3
  product images, or `'webpage'` with an optional style image followed by a subject image.
- Kling middle frames and Vidu mask edits are not supported.

## Music

`happyshrimp-2.0` turns a description into a song or an instrumental of 10 seconds to 10
minutes through `audio.music`. It is only served on a workspace domain, so set
`settings.workspaceId` or `BAILIAN_BASE_URL`.

```ts
const { outputs } = await mb.generate({
  capability: 'audio.music',
  model: 'bailian:happyshrimp-2.0',
  input: {
    prompt: '用音频1的旋律改编成民谣，女声，约两分钟。',
    extra: { lyrics: '[Verse]\n…', ref_audios: ['https://example.com/demo.mp3'] },
  },
})
```

Describe the length in the prompt. The result is the MP3 file and a JSON output with the title,
lyrics, line timings and a link to the WAV version. Links expire after 24 hours.

## Pinning a DeepSeek snapshot

For DeepSeek V4.1 Flash, select `bailian:deepseek-v4.1-flash` to follow the rolling
version. [Bailian's model page](https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash)
lists 1214 as the current snapshot as of December 25, 2026. To pin a snapshot,
use the complete ID with its channel, for example
`bailian:deepseek-v4.1-flash-1017` or `bailian-plan:deepseek-v4.1-flash-1214`.
The snapshots keep their suffix on all three channels. The same applies to the pinned `deepseek-v4-pro-0813` snapshot.

For `bailian:deepseek-v4.1-flash` and `bailian:deepseek-v4.1-flash-1017`, use
`input.extra.image_detail` in the SDK or CLI, or `image_detail` in MCP chat.
It sets `image_url.detail` on every input image. Bailian treats `original` like
`high`. Omit this option to keep the provider's default processing.

## Capabilities

`submit` supports `text.chat`, `image.generate`, `audio.speech`, synchronous `audio.transcribe` and asynchronous
`video.generate` and `audio.music`. Use `poll` and `cancel` with DashScope task IDs.
The default executor uses the [Alibaba AI SDK provider](https://ai-sdk.dev/providers/ai-sdk-providers/alibaba)
to submit supported Wan video tasks. It selects the native endpoint for
other protocols and additional vendor parameters before making a request.
Standard text embeddings use the OpenAI-compatible provider and retain the
upstream indices and request ID.

Chat streams through the OpenAI-compatible endpoint. Keep assistant-message
continuations for multi-turn tool calls on reasoning models. Image and video
requests validate options against the selected model and map supported fields
into the upstream request. For `image.edit` and `image.process` inject the
Node helpers described below.

## Speech, ASR and voice capabilities

These operations use plain HTTP through `ctx.fetch`; there is no WebSocket. They are exported as
functions and are also callable as native operations:

| Capability                                     | Module     | Endpoint                                                      | Native op                                   |
| ---------------------------------------------- | ---------- | ------------------------------------------------------------- | ------------------------------------------- |
| Qwen-Audio-TTS / CosyVoice (SpeechSynthesizer) | `tts.ts`   | `POST /api/v1/services/audio/tts/SpeechSynthesizer`           | `qwen-audio-tts`                            |
| ASR (`qwen3-asr-flash`)                        | `asr.ts`   | `POST /compatible-mode/v1/chat/completions` (non-streaming)   | `asr`                                       |
| Qwen Audio 3.1 ASR and Understanding           | `asr.ts`   | `POST /api/v1/services/aigc/multimodal-generation/generation` | `asr`                                       |
| Voice cloning (`voice-enrollment`)             | `voice.ts` | `POST /api/v1/services/audio/tts/customization`               | `voice-clone`                               |
| Voice design / list / query                    | `voice.ts` | same customization endpoint                                   | `voice-design`, `voice-list`, `voice-query` |

For `qwen-audio-3.1-understanding`, use `context` as the task prompt, including any language
instructions. Omit it for transcription. Supply an HTTP(S) URL or audio data URI and set
`parameters.format` if the audio format cannot be inferred.

`synthesizeQwenAudioTts` handles a single chunk (<= 250 characters); `splitText` is exported
for hosts that need chunking. The SDK never auto-retries an ambiguous submission.

Every speech model lives in `src/models/` as a declaration; the adapter reads it instead of
keeping a model list in code:

- the channel `protocol` or `endpoint` selects the request format, including the MiniMax variant,
- `limits.instruction` / `limits.speech.instructionMaxLength` decide whether an instruction
  is accepted and how long it may be;
- `limits.speech.voiceClone` / `voiceDesign` / `cloneLanguages` / `clonePreprocess` decide
  which models can be cloned or designed, which `language_hints` they accept and whether the
  audio-preprocessing parameters apply;
- `default: true` marks the default speech model (`qwen-audio-3.1-tts-flash`), and
  `limits.speech.defaultVoice` is the system voice used when the caller does not pass one.

`resolveTtsModel` picks the model as follows: an explicit model wins, then a custom
voice ID prefix (`{target_model}-…`), then the declared default model when no voice and no
extra parameters are given and `language` is empty or a language code; every other
call (a `qwen3` voice, a non-code `language`, extra `parameters`) falls back to
`qwen3-tts-flash`.

## Source layout

`adapter.ts` resolves the model and dispatches; each capability has its own module:

| Module                                      | Covers                                                       |
| ------------------------------------------- | ------------------------------------------------------------ |
| `chat.ts`                                   | `text.chat`                                                  |
| `image.ts`                                  | `image.generate`, `image.edit`, `image.process`              |
| `video.ts`                                  | `video.generate`                                             |
| `speech.ts`                                 | `audio.speech`, `audio.transcribe`                           |
| `music.ts`                                  | `audio.music`                                                |
| `tasks.ts`                                  | `poll`, `cancel` and task results                            |
| `media.ts`                                  | Reading, inlining and uploading assets                       |
| `resale.ts`                                 | Request bodies of the resold Kling, PixVerse and Vidu models |
| `tts.ts`, `asr.ts`, `voice.ts`, `native.ts` | Protocol functions and native operations                     |

## Native operations

Declared in `BAILIAN_NATIVE_OPERATIONS`; each op's input JSON Schema is declared by the
adapter in `nativeOperationSchemas` (for the MCP generator):

- `rerank` — `POST /api/v1/services/rerank/text-rerank/text-rerank`
- `text-embed` — text (`/compatible-mode/v1/embeddings`) or multimodal (`/api/v1/services/embeddings/multimodal-embedding/multimodal-embedding`)
- `listModels`, `qwen-audio-tts`, `audio-generation`, `asr` and `asr-filetrans`
- `voice-clone`, `voice-design`, `voice-list` and `voice-query`
- `edit-video` — submit an asynchronous video edit (MCP `edit_video`)
- `digital-human-lipsync` — `wan2.2-s2v` portrait animation (async task)
- `raw-request` — arbitrary `path` / `method` / `body` fallback

## Node-only subpath

`modelbay/bailian/node` exports `buildImageEditRequest()` plus the Node-only
mask handling and upload:

- `prepareEditMask(base, mask)` normalizes the mask with `sharp`: apply the EXIF
  orientation, resize it to the base image (the platform requires both to have the
  same resolution), threshold it to pure black / white and emit a PNG. The platform
  only recognizes a painted region that is exactly RGB(255,255,255) and a kept region
  that is exactly RGB(0,0,0), so anti-aliased edges would otherwise be ignored.
- `prepareImageEditRequest(ctx, opts)` runs the whole flow — process the mask, upload
  the base image and the mask to the DashScope temporary OSS store (48 h) and build the
  `description_edit_with_mask` body.
- `prepareImageProcessRequest(ctx, opts)` uploads the source image and builds the
  `super_resolution` (AI upscale) or `expand` (outpaint) body.

Install `sharp` (Apache-2.0) in the host project when using mask processing.
It is an optional Node peer dependency. The root entry deliberately excludes the subpath.

**Injecting the Node-only capabilities.** Both capabilities are injection points, so
the root entry never imports `sharp`:

```ts
import { createBailianAdapter, models } from 'modelbay/bailian'
import {
  prepareImageEditRequest,
  prepareImageProcessRequest,
} from 'modelbay/bailian/node'

const adapter = createBailianAdapter(models, {
  edit: prepareImageEditRequest,
  process: prepareImageProcessRequest,
})
```

With the implementations injected, `submit` for `image.edit` / `image.process` sends the
real request to `/api/v1/services/aigc/image2image/image-synthesis` with the async and
OSS-resolve headers and returns the `task_id` for polling. The root entry still
validates the request first — the prompt, the number of images (`limits.count.max`,
rejected before any upload), the upscale factor and the outpaint ratios (all read from
the model declaration). When the caller leaves the factor or the ratios out, the
declaration's `limits.process.scale.default` / `limits.process.expansion.default` are
used (those are product-level defaults; the official docs give no defaults for them). Without an injected implementation the capability fails with
`invalid_input` naming this subpath and the injection above.

## Errors and redaction

All failures are `ProviderError` with a `ProviderErrorCode`; the raw upstream code/message
is kept in `error.cause` (credentials scrubbed). POST submissions are never marked
retryable and gateway failures are flagged `outcome: 'unknown'`. Recorded fixtures under
`test/fixtures/` have `Authorization` and credentials replaced with `<redacted>`.
