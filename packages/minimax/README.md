# @modelbay/minimax

> Internal workspace package, not published to npm. Install `modelbay` and import these exports from `modelbay/minimax`.

MiniMax adapter for [Modelbay](../../README.md). MIT licensed.

```ts
import { minimaxAdapter } from 'modelbay/minimax'
import { createAdapterContext } from 'modelbay'

const ctx = createAdapterContext({ secrets: { MINIMAX_API_KEY: '...' } })
const result = await minimaxAdapter.submit(
  { capability: 'text.chat', model: 'MiniMax-M3.1-Flash', input: { messages: [{ role: 'user', content: 'Hi' }] } },
  ctx,
)
```

Supply `MINIMAX_API_KEY`. The default host is `api.minimax.cn`.
`MINIMAX_REGION=global` selects `api.minimax.io`. A custom `MINIMAX_BASE_URL`
can override the environment-based selection. An explicit host region in
`ctx.settings` takes precedence. Media inputs need `ctx.files` or `ctx.assets`.

## Capabilities

`submit` supports `text.chat`, `image.generate`, asynchronous `video.generate`
and `audio.speech`. For H3 V2 tasks, `poll` reads the status and `cancel`
sends a cancellation only for a queued task. The [official catalog](https://platform.minimax.cn/docs/faq/models)
lists the music models as retired and allows historical paid customers to keep using
the existing API directly. Modelbay keeps those declarations for reference only.
The MCP server omits `music_generation`.

### Chat Completions

The SDK and MCP `chat` tool use `/v1/chat/completions`. The default is
`minimax:MiniMax-M3.1-Flash`. Use `minimax:MiniMax-M4-Highspeed` with a
pay-as-you-go key, or `minimax:DeepSeek-Flash` for the third-party Flash model.
The [model comparison](https://platform.minimax.cn/docs/guides/text-models-matrix)
describes thinking modes, effort and output limits. Models offered only through
Messages or Responses are outside this adapter's Chat Completions catalog.

Use `input.extra` for `thinking` and `reasoning_effort` in the SDK. MCP accepts
those fields directly alongside `prompt`, `history` and `images`. M4 and
M3.1 Flash require adaptive thinking. DeepSeek Flash accepts `temperature` when
thinking is off and `top_p` when it is on. Fixed sampling parameters are omitted.
The adapter owns the wire model, messages, streaming and output options.
`input.maxTokens` takes precedence over token limits in `extra`. Image inputs
are checked against the selected declaration, including images in history.

## Native operations

Declared in `MINIMAX_NATIVE_OPERATIONS`; each op's input JSON Schema is declared by the
adapter in `nativeOperationSchemas` (for the MCP generator). Supported operations:

- `context-ir` — `POST /v2/h3_context_ir` (H3 structured prompt enhancement, async)
- `image-context-ir` — `POST /v1/h3_image_context_ir` (image prompt enhancement)
- `video-2k-rerender` — `POST /v2/video_regeneration` (768P -> 2K regeneration)

Also implemented:

- `voice-clone` — multipart upload + `POST /v1/voice_clone`
- `voice-design` — `POST /v1/voice_design`
- `upload-file` — `POST /v1/files/upload` (FormData via `ctx.assets`)
- `list-video-tasks` — `GET /v2/query/video_generation` (paginated)
- `delete-video-task` — cancel a queued task or remove a completed task record
- `listModels` — `GET /v1/models` with the current credentials
- `raw-request` — a relative path, GET / POST / DELETE, body and query

MCP exposes `create_h3_context_ir_task` and `h3_image_context_ir` for prompt enhancement.
Enable the `management` group for `list_video_tasks`, `delete_video_task` and `regenerate_video`,
or the `node` group for `upload_file`.

## Errors and redaction

Business errors (`base_resp.status_code`, `error.type`) are normalized to
`ProviderErrorCode`; the raw code/message is preserved in `error.cause` with credentials
scrubbed. POST submissions are never retryable, gateway failures are flagged
`outcome: 'unknown'`, and query GETs may be retried on rate-limit / unavailable / timeout.
Recorded fixtures under `test/fixtures/` have `Authorization` replaced with `<redacted>`.
