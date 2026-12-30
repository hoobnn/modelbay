# @modelbay/ark

> Internal workspace package, not published to npm. Install `modelbay` and import these exports from `modelbay/ark` (Node-only helpers: `modelbay/ark/node`).

Volcengine Ark adapter for [Modelbay](../../README.md). MIT licensed.

This package exposes **two** `PlatformAdapter`s, one per Ark data plane:

| Export           | Adapter id      | Channel    | Base URL                                        | Secret                   |
| ---------------- | --------------- | ---------- | ----------------------------------------------- | ------------------------ |
| `arkAdapter`     | `volc/ark`      | `ark`      | `https://ark.cn-beijing.volces.com/api/v3`      | `ARK_API_KEY`            |
| `arkPlanAdapter` | `volc/ark-plan` | `ark-plan` | `https://ark.cn-beijing.volces.com/api/plan/v3` | `ARK_AGENT_PLAN_API_KEY` |

The root exports `models` and `channels`. A shared declaration maps each
pay-per-use ID to its plan ID, for example `doubao-seedream-5-0-pro-260628`
to `doubao-seedream-5.0-pro`. Use `ark-plan:doubao-seedream-5.0-pro` to select
the plan explicitly. The plan adapter also translates the pay-per-use ID on
a shared declaration. It rejects known models that lack a plan entry and
passes through custom endpoint IDs.

Use `ark-plan:minimax-m4` for plan-only chat. An unprefixed `kimi-k3.2-flash`
stays on the plan; use `ark:kimi-k3-2-flash-261221` for pay-per-use. Check the
[Agent Plan catalog](https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview)
for tier and input support. The [retirement notice](https://docs.volcengine.com/docs/ark/agent-plan-personal-model-deprecation-announcement?lang=zh) lists
shutdown dates that apply to the plan channel only:

| Plan model                   | Shutdown   | Migrate to                     |
| ---------------------------- | ---------- | ------------------------------ |
| `ark-plan:kimi-k3`           | 2026-11-25 | `ark-plan:kimi-k3.1-pro`       |
| `ark-plan:glm-5.3`           | 2027-01-05 | `ark-plan:glm-5.4`             |
| `ark-plan:kimi-k2.8-preview` | 2027-01-06 | `ark-plan:kimi-k3.1-pro`       |
| `ark-plan:deepseek-v4-flash` | 2027-01-06 | `ark-plan:deepseek-v4.1-flash` |

Pay-per-use `ark:deepseek-v4-flash-ga-260731` stays available.

## Choosing a chat snapshot

| Model                            | Pay-per-use ID                           | Agent Plan ID                       |
| -------------------------------- | ---------------------------------------- | ----------------------------------- |
| Doubao Seed 2.2 Turbo            | `ark:doubao-seed-2-2-turbo-261215`       | `ark-plan:doubao-seed-2.2-turbo`    |
| Coze 2.2 Turbo                   | `ark:coze-2-2-turbo-261215`              | `ark-plan:coze-2.2-turbo`           |
| DeepSeek V4.1 Flash 1214         | `ark:deepseek-v4-1-flash-261214`         | `ark-plan:deepseek-v4.1-flash-1214` |
| DeepSeek V4.1 Flash 1214 Economy | `ark:deepseek-v4-1-flash-economy-261214` | —                                   |

The [Ark catalog](https://docs.volcengine.com/docs/ark/model-list?lang=zh)
lists separate pay-per-use IDs for the standard and Economy snapshots.
The pay-per-use IDs from 0.8.3 are still accepted and resolve to the IDs above.
The [Agent Plan catalog](https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview)
also lists the rolling `ark-plan:deepseek-v4.1-flash` as updated to 1214.
To pin the older October snapshot, use `ark:deepseek-v4-1-flash-261017`.
The two Turbo models use fixed sampling settings, so the adapter omits
`temperature` and `top_p` on both Chat Completions and Responses requests.

## Capabilities and endpoints

| Capability                                               | Endpoint                                               | Result                                                 |
| -------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| `text.chat`                                              | `POST /chat/completions`                               | streamed text / tool calls / JSON                      |
| `text.chat` (pay-per-use)                                | `POST /responses`                                      | search or continuation, non-streaming                  |
| `text.embed` (pay-per-use)                               | `POST /embeddings/multimodal`                          | JSON vectors and usage                                 |
| `image.generate`                                         | `POST /images/generations`                             | `b64_json` or URL file outputs                         |
| `image.process`                                          | `POST /images/generations`                             | Seedream layer decomposition (cutout)                  |
| `audio.music`, `audio.sfx`, `native('audio-generation')` | `POST /contents/generations`                           | synchronous audio tracks, optional video and subtitles |
| `video.generate`                                         | `POST /contents/generations/tasks`                     | asynchronous task (`remoteId`)                         |
| `poll` / `cancel`                                        | `GET`/`DELETE /contents/generations/tasks/{id}`        | task lifecycle                                         |
| `native('listModels')`                                   | `GET /models` on `ark`, signed directory on `ark-plan` | remote catalog                                         |
| `native('listTasks')`                                    | `GET /contents/generations/tasks?page_size=1`          | task list for connection checks                        |

The default executor uses the [ByteDance AI SDK provider](https://ai-sdk.dev/providers/ai-sdk-providers/bytedance)
to build Seedream image and Seedance video requests for both channels. Modelbay
handles ordered image results containing both URLs and bytes, uploaded references
and the explicit role of a single starting frame.

The SDK polls video tasks with `runJob()` from `modelbay`. The adapter
returns `{ state: 'pending', remoteId, pollAfterMs: 5000 }` and parses
`queued` / `running` / `succeeded` / `failed` / `cancelled` / `expired`.

[Seed-World](https://docs.volcengine.com/docs/ark/seed-world-1-0?lang=zh)
requires an invitation and a live interactive session. Modelbay's
`video.generate` tasks do not support it.

## Seedance video generation

Select `ark:doubao-seedance-2-6-261215` or the lower-cost
`ark:doubao-seedance-2-6-flash-261215` with `ARK_API_KEY` for Seedance 2.6.
The [Agent Plan catalog](https://docs.volcengine.com/docs/ark/agent-plan-personal-visual-models?lang=zh)
lists 2.5 and 2.5 Flash. The default and the `seedance` alias still select 2.5.

| Model              | Output resolution             | Maximum image / video / audio references |
| ------------------ | ----------------------------- | ---------------------------------------- |
| Seedance 2.6       | `720p`, `1080p`, `4k`         | 30 / 10 / 10                             |
| Seedance 2.6 Flash | `480p`, `720p`, `1080p`       | 10 / 5 / 5                               |
| Seedance 2.5       | `480p`, `720p`, `1080p`, `4k` | 30 / 10 / 10                             |
| Seedance 2.5 Flash | `480p`, `720p`                | 10 / 5 / 5                               |

All four models support 4–30 seconds of MP4 or MOV output. For a first
frame or a pair of frames, Ark follows the first frame's aspect ratio.
Seedance 2.6 and 2.6 Flash accept audio alone as a reference and have no draft mode.

For [the Seedance 2.6 and 2.5 series](https://docs.volcengine.com/docs/ark/seedance-2-5-and-2-6?lang=zh),
each video reference must be 2–30 seconds long, with a combined limit of 30 seconds.
When `extra.omni_reference_task_type` is `edit`, the **video being edited**
must be at least 4 seconds long. A 2-second supporting clip can accompany it.
With local duration metadata the SDK checks that at least one clip qualifies
before uploading. Identify the target in the prompt. Ark makes the final
selection and can reject a shorter target.

On `ark-plan`, `audio.speech` uses `doubao-seed-tts-2.0` and the plan key.
It delegates synthesis to the Doubao Speech implementation, selecting
`/api/v3/plan/tts/unidirectional`. Streaming `audio.transcribe` requires
the Node helpers below. For multimodal embeddings, explicitly select
`ark:doubao-embedding-vision-251215`. Embeddings require the pay-per-use channel.

## Seed Audio 1.5

Select `ark:doubao-seed-audio-1-5-261128` with `ARK_API_KEY`, or
`ark-plan:doubao-seed-audio-1.5` with `ARK_AGENT_PLAN_API_KEY` on a Large or
higher plan. The
[Ark audio endpoint](https://docs.volcengine.com/docs/ark/generate-audio-api?lang=zh)
is synchronous on both channels. Doubao Speech continues to serve `doubao-speech:seed-audio-1.0` with its own credentials.

Use `mb.native({ model, op: 'audio-generation', params })` in the SDK.
The MCP tool `generate_audio` accepts the same parameters as top-level fields.

| Task                              | Parameters                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Generate sound, music or dialogue | Write a `prompt` including any timing instructions.                                                                   |
| Generate from references          | Add `reference_audios` in prompt order, `reference_video`, or both. Use `reference_image` on its own with the prompt. |
| Separate tracks                   | Supply `separate_audio` and a `prompt` describing which tracks to isolate or combine.                                 |
| Dub a video                       | Supply `dubbing_video` and `dubbing_config.target_language`. Omit `prompt`.                                           |

```ts
import { createModelbay } from 'modelbay'

const mb = createModelbay()
const model = 'ark:doubao-seed-audio-1-5-261128'
const result = await mb.native({
  model,
  op: 'audio-generation',
  params: {
    dubbing_video: 'tos://your-bucket/interview.mp4',
    dubbing_config: {
      target_language: 'en',
      dialogue_enhancement: 'low',
      glossaries: [{ source: '火山方舟', target: 'ModelArk' }],
    },
    output_format: 'mp3',
    include: ['video_url', 'subtitles.srt', 'subtitles_source.srt'],
  },
})
```

For custom dubbing, replace `glossaries` with
`custom_subtitle: { format: 'srt', url: 'https://example.org/translation.srt' }`.
Ark reads that UTF-8 subtitle track directly and omits subtitle files in the response.
For automatic translation, a glossary item containing only `source` is a hotword.
Set `dubbing_config.loudness_mode` to `adaptive` to match the source video's
loudness. The default, `fixed`, normalizes to a standard level.

Use public HTTP(S) URLs, audio/image data URIs or authorized `tos://` video
and subtitle objects. Reference audio also accepts `speaker://` presets and
`file://file-v-…` voice IDs. Local paths require an asset source and local
videos require an uploader. MCP injects both when storage is configured.
See the [official examples](https://docs.volcengine.com/docs/ark/seed-audio-1-5?lang=zh).

Audio formats are WAV, MP3, PCM and Ogg Opus. Use `audio_config.sample_rate`
to set the sample rate. Speed, pitch and loudness adjustments apply only
to generation. Each stem keeps its `role` and `description`. Translated
and original subtitles have separate names (`subtitles` and `subtitles_source`)
with SRT or JSONL extensions. Download URLs expire after 24 hours. The JSON
output includes the request ID, effective settings and original usage.
`usage.seconds` uses the billed duration across all tracks, which can differ
from the final playback time. Allow enough time for the HTTP response.
If the connection drops, check the request in Ark before resubmitting.

## Seedream 5.5

`ark:doubao-seedream-5-5-261028` supports single-image generation and editing
with up to ten reference images, native RGBA output, and layer decomposition.
Use `image.generate` with `extra.background: 'transparent'` for an RGBA image
(PNG is the model default; JPEG with a transparent background is rejected).
Use `image.process` with `operation: 'cutout'` and optional
`extra.layer_decomposition_options: { max_images: 100, text_recognition: true }`
for up to 99 layers plus the base image. OCR data is preserved in the JSON layer
metadata. `extra.size` may select the decomposition resolution, including `auto`.
Agent Plan lists `ark-plan:doubao-seedream-5.5` for image generation.

## Text chat and routing

Chat Completions streams through `/chat/completions`. The adapter accepts
`thinking`, `top_p`, `frequency_penalty`, `presence_penalty` and
`prompt_cache_key` in `input.extra`. It rejects unknown keys before submission.
Pass `input.jsonSchema` for locally validated JSON. For Agent Plan tool calls,
retain `ChatMessage.continuation` on assistant messages to replay reasoning and
encrypted content when continuing with the same model.

On supported pay-per-use models, setting `web_search`, `previous_response_id`
or `max_tool_calls` in `input.extra` selects `/responses`. This path returns a
completed response and JSON metadata with the response ID. It accepts
`thinking`, `top_p` and `prompt_cache_key`, and rejects custom tools, structured
output, frequency and presence penalties. See [the request builder](src/responses.ts).

## HTTP, errors and secrets

- All requests go through `ctx.fetch` (host-injected); the global `fetch` is
  never called. Keys are read with `ctx.secret(name)` and never persisted.
- Transport failures are classified as `cancelled` / `timeout` / `unavailable`;
  retryable errors (`rate_limit`, `unavailable`, `timeout`) are retried for GET
  only (up to 2 attempts). POST submissions are never retried and are marked
  `outcome: 'unknown'` on gateway timeouts / 5xx, because the platform may
  already have accepted and billed them.
- Every failure throws `ProviderError` with a `ProviderErrorCode`; the upstream
  HTTP status, code and (redacted) message are kept in `cause`.
- `Authorization`, keys, account ids and signatures in error text are replaced
  with `<redacted>`; recorded fixtures in `test/fixtures/` use `<redacted>` too.

## Node-only subpath

Import the following helpers from `modelbay/ark/node`. The root entry stays runtime-neutral.

- `s3Target()` / `referenceStorageHost()` / `presignS3()` / `objectKey()` — S3
  SigV4 presigning for reference-video uploads (`node:crypto`).
- `tosUploader()` / `s3Uploader()` / `referenceUploader()` — reference-video
  upload: the official SDK signs locally, the host PUTs the bytes through
  `ctx.fetch`, and the uploader returns a time-limited read URL.
- `referenceStorageFrom()` / `uploadReferenceVideo()` — the same upload behind
  the adapter's injection point (`createArkAdapter(models, { uploadVideo })`),
  reading the storage settings from the host configuration.
- `planDirectoryHeaders()` / `listPlanModels()` — the AK/SK-signed Agent Plan
  model-directory request (`node:crypto`).
- `asrFrame()` / `asrPacket()` — the gzip frame codec for plan ASR (`node:zlib`).
- `planAsrHeaders()` / `planAsrPayload()` / `planAsrSegments()` /
  `transcribePlan()` — the Agent Plan streaming ASR: the request headers
  (`X-Api-Key`, `X-Api-Resource-Id: volc.seedasr.sauc.duration`,
  `X-Api-Request-Id`, `X-Api-Connect-Id`), the `user`/`audio`/`request` body, the
  200 ms audio segmentation and the WebSocket session.

**Agent Plan streaming ASR.** `transcribePlan(ctx, { audio })` opens the official
WebSocket endpoint (`wss://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_nostream`,
or `bigmodel_async` with `duplex: true`), sends the full client request, streams the
PCM audio and returns the transcript. The WebSocket comes from `ws` (MIT), an
**optional peer dependency** — install it next to this subpath, or pass your own
socket factory as the third argument. Hosts that already own a socket pool can
therefore use this package without `ws` at all.

**Reference-video upload.** `referenceUploader(ctx, storage)` picks the backend:
`tos` signs with `@volcengine/tos-sdk` (MIT, an **optional peer dependency** the
integrator installs), every other storage (`oss` / `cos` / `s3`) is presigned with
the SigV4 implementation above and needs no extra SDK. The upload itself always
goes through the host's `ctx.fetch`, so permissions, cancellation and the network
proxy stay with the host. The bucket, region and the `ARK_TOS_ACCESS_KEY` /
`ARK_TOS_SECRET_KEY` pair are required; a failed upload is reported before the
generation is submitted, and neither the signed URL nor the keys reach the logs
or the error cause. The plan directory uses a separate pair of credentials,
`ARK_PLAN_ACCESS_KEY` and `ARK_PLAN_SECRET_KEY`, for `listPlanModels`.

**Injecting the uploader.** The root entry stays runtime-agnostic, so the
adapter asks for the uploader instead of importing the SDK:

```ts
import { createArkAdapter, models } from 'modelbay/ark'
import { uploadReferenceVideo } from 'modelbay/ark/node'

const adapter = createArkAdapter(models, { uploadVideo: uploadReferenceVideo })
```

`video.generate` splits the references by kind: images go to `image_url`, audio
to `audio_url`, and videos are uploaded first and then sent as
`video_url` with `role: 'reference_video'` (the API does not accept a video
reference inline). Without an injected uploader a video reference fails with
`invalid_input` and names the subpath and the injection above; a request with
only image references needs no uploader.

`uploadReferenceVideo(ctx, file)` reads the storage settings from the host
configuration (`ARK_REFERENCE_STORAGE`, `ARK_REFERENCE_ENDPOINT`,
`ARK_REFERENCE_PATH_STYLE`, `ARK_REFERENCE_BUCKET`, `ARK_REFERENCE_REGION`)
and the key pair
`ARK_TOS_ACCESS_KEY` / `ARK_TOS_SECRET_KEY`. `referenceStorageFrom(ctx)`
exposes the same lookup for hosts that build the uploader themselves.

## Tests

`test/**/*.test.ts` + `test/fixtures/*.json` replay recorded request/response
pairs with an injected fake `ctx.fetch`; no network access. Coverage covers
request construction, response parsing (success / pending / failed), error
mapping (401 / 429 / 5xx), async polling and the default-model-active rule.
