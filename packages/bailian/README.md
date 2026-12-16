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

`createBailianPlanAdapter` (channel `bailian-plan`) handles `text.chat` for the Token Plan:
it reads `BAILIAN_TOKEN_PLAN_API_KEY` and sends to
`https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`. Use `bailian-plan:qwen4-max` or
`bailian-plan:glm-5.4` to select the plan explicitly. The preview ID `qwen4-max-preview` is retired. Plan models
are declared `agentOnly`: the Token Plan terms limit them to interactive use inside coding and
agent tools.

## Pinning a DeepSeek snapshot

For DeepSeek V4.1 Flash, select `bailian:deepseek-v4.1-flash` to follow the rolling
version. [Bailian's model page](https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash)
lists the current snapshot as 1017 as of December 16, 2026 and estimates
the switch to 1214 for December 22, 2026. To pin a snapshot across the
change, use the complete ID with its channel, for example
`bailian:deepseek-v4.1-flash-1017` or `bailian-plan:deepseek-v4.1-flash-1214`.
Both snapshots keep their suffix on both channels.

## Capabilities

`submit` supports `text.chat`, `image.generate`, `audio.speech` and asynchronous
`video.generate`. Use `poll` and `cancel` with DashScope task IDs.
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
