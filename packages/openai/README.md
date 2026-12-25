# @modelbay/openai

> Internal workspace package, not published to npm. Install `modelbay` and import these exports from `modelbay/openai` (Node-only helpers: `modelbay/openai/node`).

OpenAI and OpenAI-compatible adapters for [Modelbay](../../README.md). MIT licensed.

| Export                    | Adapter id          | Channel             | Secret                                              |
| ------------------------- | ------------------- | ------------------- | --------------------------------------------------- |
| `openaiAdapter`           | `openai/api`        | `openai`            | `OPENAI_API_KEY`                                    |
| `openaiCompatibleAdapter` | `openai/compatible` | `openai-compatible` | `COMPATIBLE_API_KEY` or `OPENAI_COMPATIBLE_API_KEY` |

The root exports `models`, `channels`, both adapter factories, and
`nativeOperationSchemas`. It uses runtime-neutral APIs; Node helpers live in `/node`.

## Models

Modelbay defaults to `openai:gpt-6.3-astra` for chat and
`openai:gpt-image-2.6-sunburst` for image generation and edits.

- Chat models include GPT-6.3 Astra, GPT-6.2 Astra and Sol, GPT-6.1 Sol and
  Terra, GPT-6 Astra and Luna.
- Images use Sunburst or Flare from the GPT Image 2.6 and 2.5 families.
- Embeddings use `text-embedding-3-small` (default) or `text-embedding-3-large`.
- Use `modelbay models openai` for the catalog in your installed version.

Model options, limits, sources, aliases and defaults are declared in `src/models/`.
The [verification notes](../../docs/openai.md) record documentation discrepancies.
Unknown official IDs require `remoteOnly: true`; known models validate their declared options.

## Capabilities and endpoints

| Operation                        | Official endpoint              | Result                                                       |
| -------------------------------- | ------------------------------ | ------------------------------------------------------------ |
| `text.chat`                      | `POST /responses` (SSE)        | Text, function calls or validated JSON                       |
| Compatible `text.chat`           | `POST /chat/completions` (SSE) | Text, function calls or JSON                                 |
| `image.generate`                 | `POST /images/generations`     | References or a previous request ID route to `/images/edits` |
| `image.edit`                     | `POST /images/edits`           | Mask-guided raster edit; injected mask converter required    |
| `text.embed`                     | `POST /embeddings`             | Vectors with their input index, plus token usage             |
| `native('listModels')`           | `GET /models`                  | Remote model list                                            |
| Official `native('raw-request')` | Responses JSON endpoints       | Full response object, including IDs, items and status        |

Normalized `submit()` completes synchronously; `poll()` rejects because it has no
normalized job lifecycle. Background Responses use the native interface below.

## Text chat

The official adapter uses the [Responses API](https://developers.openai.com/api/docs/guides/migrate-to-responses).
It defaults to `store: false`, requests `reasoning.encrypted_content` and preserves
same-model encrypted reasoning for function-call continuations. SSE requires a
terminal response event. Truncated streams keep `outcome: 'unknown'`.

Options go in `input.extra`:

| Option                                                                        | Wire field                                                                                      |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `reasoning_effort`                                                            | `reasoning.effort`; GPT-6.2 rejects `none`. Terra and Luna accept it. Check each model's schema |
| `reasoning_mode`, `reasoning_summary`, `reasoning_context`                    | `reasoning.mode`, `.summary`, `.context`                                                        |
| `verbosity`                                                                   | `text.verbosity`                                                                                |
| `service_tier`, `parallel_tool_calls`, `safety_identifier`, `metadata`        | Same name                                                                                       |
| `prompt_cache_key`, `prompt_cache_options`                                    | Same name                                                                                       |
| `store`, `previous_response_id`, `conversation`, `truncation`, `instructions` | Same name                                                                                       |
| `reasoning`, `text`, `include`                                                | Native objects; nested reasoning/verbosity take precedence over aliases; include is additive    |

Other native top-level fields pass through. The normalized model, input, stream,
function definitions, tool choice, temperature and token budget remain authoritative.
`input.jsonSchema` becomes `text.format` and is also validated locally.
`conversation` and `previous_response_id` are mutually exclusive.
Background generation and cache prewarming require `raw-request` because they can
return a status without generated text. Use it for built-in tools, reasoning
summaries, citations, compaction items, async function definitions, or response IDs
that the normalized output does not represent.

The compatible adapter streams Chat Completions and requires `[DONE]`. Its Base URL
precedence is `ctx.settings.baseURL`, `input.extra.baseURL`, then
`OPENAI_COMPATIBLE_BASE_URL`. `ctx.settings.model` overrides the wire model ID.
`ctx.settings.structured: 'json_schema'` enables strict schemas; the default is
`json_object`. Other non-reserved fields pass through under the compatible protocol;
OpenAI-specific Responses guarantees do not apply to that channel.

## Embeddings

`text.embed` takes `input.input`, a list of 1–2048 non-empty strings.
`extra.dimensions` shortens the vectors, up to the model's default size. The JSON
output holds `data`, where each item keeps the `index` of its input. Vectors from
different models are not comparable. The compatible channel does not offer this capability.

## Images

Standard text-to-image requests use [`generateImage`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-image)
with a single batch and automatic retries disabled. JSON edits and requests for
encrypted edit state use the native Images API.

Both image generations and edits forward declared `quality`, `background`,
`output_format`, `output_compression`, `moderation`, `safety_identifier` and `size`
options. Size precedence is explicit `width` / `height`, then `extra.size`, then
`extra.aspectRatio`, then the declaration default. For masked edits use `extra.size`.
JPEG and WebP accept compression. Transparent output requires PNG or WebP.
Both families support `xhigh` and `max` quality. For custom sizes, see the
[dimension and pixel limits](https://developers.openai.com/api/docs/guides/image-generation#size-and-quality-options).

GPT Image 2.6 additionally accepts `complexity`, SVG author settings (`svg.model`
and `svg.reasoning.effort`), and GIF `frame_count` / `frame_duration_ms`.
Both formats accept still reference images through `/images/edits`. SVG requires
one output. GIF accepts 2–16 frames and excludes masks. These outputs use
`image/svg+xml` and `image/gif`. Usage includes SVG author tokens.
GIF preview and SVG author selection may require project access.

For markup-guided edits, pass source images in `references` and
`extra.markup: { image_url: 'data:image/png;base64,...' }` or `{ file_id: 'file_...' }`.
The host supplies a transparent PNG annotation layer matching the first oriented
source image; Modelbay forwards it unchanged. Markup cannot be combined with a mask.
The normalized image path returns final images and rejects streaming / partial
image options. The local data URL budget remains 14 MiB per raster input, which is
stricter than upstream upload limits.

```ts
import { createAdapterContext } from 'modelbay'
import { openaiAdapter } from 'modelbay/openai'

const ctx = createAdapterContext({ secrets: { OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? '' } })
const result = await openaiAdapter.submit({
  capability: 'image.generate',
  model: 'openai:gpt-image-2.6-sunburst',
  input: {
    prompt: 'A looping lantern animation',
    extra: { output_format: 'gif', frame_count: 9, frame_duration_ms: 200, complexity: 'medium' },
  },
}, ctx)
```

### Continuing an image edit

Use `image.generate` with options in `input.extra`. MCP accepts the same options
on `generate_image` and calls its reference list `images`. The first output is
the image. When available, continuation data follows in a JSON output.

- **Saved edits** use GPT Image 2.6 Sunburst. For projects with storage enabled,
  start with `references` and `store: true`. Pass the latest `value.request_id`
  as `previous_request_id` with a new prompt in the same project. Leave out
  `references` to reuse the saved images. All IDs in the sequence expire 30 days
  after the first save. Modelbay leaves `store` unset by default. OpenAI may save
  eligible edits automatically. Send `store: false` to skip saving that edit.
- **Edit state** works with GPT Image 2.6 Sunburst and Flare, including projects
  with Zero Data Retention. Set `return_edit_state: true` on each generation or
  edit whose state you need. Send `value.encrypted_edit_state` unchanged with the
  corresponding output image as the first reference. One additional reference
  is optional. Use the same organization, project and region, request one PNG,
  JPEG or WebP, and omit masks and markup. State may be large. Protect it like
  the image and keep it out of logs. If absent, start a new sequence.

For storage eligibility and extra input token costs, see
[OpenAI's guide to stable multi-turn edits](https://developers.openai.com/api/docs/guides/image-generation#stable-multi-turn-edits).

## Native Responses

`raw-request` supports `POST /responses`, `POST /responses/compact`,
`GET /responses/{id}`, `GET /responses/{id}/input_items`,
`POST /responses/{id}/cancel` and `DELETE /responses/{id}`. Paths are relative to
the official `/v1` base, methods are checked and authorization is injected.
`query` accepts scalar values or arrays. The body uses the native OpenAI schema.
Responses are returned unchanged, including failed / incomplete status resources.
This native interface accepts JSON. Reuse `ctx` and `openaiAdapter` from the
example above. [Background mode](https://developers.openai.com/api/docs/guides/background)
temporarily stores the response for polling even with `store: false`.

```ts
const response = await openaiAdapter.native!('raw-request', {
  path: '/responses',
  body: {
    model: 'gpt-6.1-sol',
    input: 'Research this question using official sources.',
    tools: [{ type: 'web_search' }],
    background: true,
    store: false,
  },
}, ctx)
// Persist response.id before polling GET /responses/{id}.
```

## HTTP, errors and secrets

All requests use host-injected `ctx.fetch`. GET can retry transient errors twice;
POST never retries. Ambiguous submissions retain `outcome: 'unknown'`.
Errors use `ProviderError`, with credentials redacted as `[redacted]`.
Authentication, quota, rate limits and moderation failures retain their categories.
Tests use injected responses and never make paid API calls.

## Node-only subpath

Import these Node-only helpers from `modelbay/openai/node`.

- `assertSameSize()` — validates that an edit mask matches the source image.
- `prepareEditMask(source, mask)` — converts the repo-wide "white = repaint"
  mask into the RGBA alpha mask OpenAI expects: the source is rotated upright
  and re-encoded as PNG, the mask is greyscaled and its brightness is inverted
  into the alpha channel (white → transparent = repaint, black → opaque =
  keep). Sizes must match, otherwise `invalid_input` is thrown. Needs `sharp`
  (Apache-2.0, optional peer dependency the integrator installs).
- `editMask` — the same conversion behind the adapter's injection point
  (`createOpenAIAdapter(models, { editMask })`).
- `prepareImageEditRequest(ctx, opts)` — the whole flow: load the original and
  the mask from `ctx.assets`, convert the mask, and return the `/images/edits`
  request body. The model defaults to the `image.edit` default declared in
  `src/models/`.

**Injecting the mask conversion.** `image.edit` needs the alpha inversion, so
the adapter asks for it instead of importing `sharp` itself:

```ts
import { createOpenAIAdapter, models } from 'modelbay/openai'
import { editMask } from 'modelbay/openai/node'

const adapter = createOpenAIAdapter(models, { editMask })
```

With the conversion injected, the root path still assembles the
`/images/edits` body (`images` / `mask` data URLs) so the root entry and the
subpath share one body builder. Without it, `image.edit` fails with
`invalid_input` naming the subpath and the injection above — it never sends the
raw white-repaint mask, whose meaning is the opposite of what OpenAI expects.
The MCP server offers reference-image edits via `generate_image`. Mask conversion is an SDK feature.

## Tests

`test/**/*.test.ts` + `test/fixtures/*.json` replay recorded request/response
pairs with an injected fake `ctx.fetch`; no network access. Coverage covers
request construction, response parsing (success / failed), error mapping
(401 / 429 / 5xx / quota / content_policy), default-model-active and the
synchronous-only `poll()` behaviour.
