# modelbay

The single install point for the [Modelbay](https://github.com/hoobnn/modelbay) SDK. It bundles
the runtime-agnostic core API and the six platform adapters, holds the platform
registry, and adds `createModelbay()` which wires everything together.

Standard chat, tool calls, structured output and supported media requests default to the
[Vercel AI SDK](https://ai-sdk.dev/docs). Modelbay handles regional and subscription
endpoints, model constraints, media preparation and resumable jobs.

MIT licensed.

## Install

```sh
pnpm add modelbay zod
```

`zod` is a peer dependency. Reuse a compatible version if your project already has it.

## Migrating from 0.8.x

Use `PlatformAdapter` and `AdapterContext` for integrations. Canvas, timeline
and plugin types now belong to the host. `parseModelRef` returns `channel`
and `model`. See the [migration guide](https://github.com/hoobnn/modelbay/blob/main/docs/migration.md)
for the removed exports, asset inputs and video option changes.

## Quick start

Set `ARK_API_KEY` for this Ark example. The SDK polls asynchronous jobs for you.

```ts
import { createModelbay } from 'modelbay'

const mb = createModelbay({ secrets: { ARK_API_KEY: process.env.ARK_API_KEY ?? '' } })
const { outputs } = await mb.generate({
  capability: 'image.generate',
  model: 'ark:doubao-seedream-5-5-261028',
  input: { prompt: 'a cat wearing a hat' },
})
// outputs[0] is a URL or bytes; the host downloads and persists it
```

Use `channel:model-id` to select a billing channel. For Ark Agent Plan, set
`ARK_AGENT_PLAN_API_KEY` and use `ark-plan:doubao-seedream-5.5`. If you omit
`model`, the SDK and CLI choose an active default from the registry independently
of the keys you have configured. Supply the key for the selected channel.

Video generation takes `input.prompt` with `video.generate`. For speech, use
`audio.speech` with `input.text` and a speech model such as
`doubao-speech:seed-tts-2.0`.

`createModelbay()` also reads the keys below from `process.env` when `secrets`
is omitted, so `createModelbay()` with no arguments is enough once the
environment is set up.

## Replace an operation

The default executor is installed with Modelbay. The registry, credentials check
and MCP discovery load no AI SDK modules. Each operation loads its default
implementation on first use. Pass a partial `ModelExecutor` to replace individual
operations for one client while keeping the platform adapters.

```ts
import { createModelbay, type ModelExecutor } from 'modelbay'

const executor: Partial<ModelExecutor> = {
  async chat({ model }) {
    return { state: 'succeeded', outputs: [{ type: 'text', text: 'Offline reply from ' + model }] }
  },
}
const mb = createModelbay({ executor, secrets: { MINIMAX_API_KEY: 'offline-fixture' } })
const answer = await mb.generate({
  capability: 'text.chat',
  model: 'minimax:MiniMax-M4',
  input: { messages: [{ role: 'user', content: 'Hello' }] },
})
```

This example returns a local reply without contacting MiniMax. Modelbay still
resolves the model, checks the selected channel and validates the input.
`chat`, `image`, `startVideo`, `embed` and `events` are independently replaceable.
The same option is available on `createAdapterContext` for direct platform calls.

Use the supplied `post` function for authenticated requests. It accepts a serialized
JSON body once during execution and binds it to the selected endpoint and key.
For a video request, either use `post` or choose the optional `submitNative`
callback before sending. Return the remote task ID so Modelbay can track it on
the original channel. Errors never trigger a second implementation or channel.

## API

| Export                                                            | Description                                                            |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `createModelbay(options)`                                         | Build a `Modelbay` with a registered model registry                    |
| `defaultAdapters(platforms?)`                                     | Runtime-agnostic adapters of every registered platform                 |
| `PLATFORMS`, `findPlatform(key)`                                  | Platform registry (`PlatformDescriptor` per platform)                  |
| `Modelbay.generate(request)`                                      | Submit and poll for a `JobOutcome` with typed outputs                  |
| `pollJob(poll, { maxWaitMs, signal? })`                           | Query an existing job until it finishes or the wait budget expires     |
| `Modelbay.native({ model, op, params, signal? })`                 | Run a model-declared operation and return its provider-specific result |
| `Modelbay.registry`                                               | `ModelRegistry` (`all`, `resolve`, `defaultFor`, `list`, ...)          |
| `Modelbay.capabilities()`                                         | Deduplicated normalized capabilities                                   |
| `Modelbay.doctor()`                                               | Key configuration report with missing names; never values              |
| `ark`, `bailian`, `minimax`, `doubaoSpeech`, `openai`, `deepseek` | Namespace re-exports of the platform packages                          |

Everything exported by `@modelbay/core` is re-exported here as well, so a
consumer can import the SDK and core types from `modelbay`.

`pollJob` calls your query function immediately unless you set `initialDelayMs`.
With `maxWaitMs: 0` the default is a single status check. When the wait budget runs
out, it returns the latest pending result. Pass the signal to your query function
as well to cancel a request already in flight.

`registry.all()` lists a shared declaration once, including all of its channel IDs.
Use `registry.list('text.chat', 'ark-plan')` to filter by capability and channel.
The catalog keeps archived models for reference. Only active models can be defaults.

## Selecting a chat model

Use a channel prefix when a model has more than one billing option. For example,
the default registry resolves the canonical ID `volc/deepseek-v4.1-flash-1214`
to Ark Agent Plan. Set `model` explicitly to choose the channel.

| Channel         | Model reference                     | Key                      |
| --------------- | ----------------------------------- | ------------------------ |
| Ark pay-per-use | `ark:deepseek-v4-1-flash-261214`    | `ARK_API_KEY`            |
| Ark Agent Plan  | `ark-plan:deepseek-v4.1-flash-1214` | `ARK_AGENT_PLAN_API_KEY` |

Check `mb.registry.resolve(model)?.channel` before sending a request. This
lookup is local. See the [Ark snapshot table](https://github.com/hoobnn/modelbay/blob/main/packages/ark/README.md#choosing-a-chat-snapshot)
for Seed, Coze and DeepSeek IDs. On Bailian, use a
[dated snapshot](https://github.com/hoobnn/modelbay/blob/main/packages/bailian/README.md#pinning-a-deepseek-snapshot)
when you need the same revision across a rolling update.
For pay-per-use `bailian:deepseek-v4.1-flash` and its `-1017` snapshot,
`input.extra.image_detail` sets the processing level for every input image.

For [MiniMax function calls](https://github.com/hoobnn/modelbay/blob/main/packages/minimax/README.md#function-tools-in-the-sdk),
pass `input.tools` and handle any `tool_calls` output in your application.
Return each result with its `toolCallId` and keep the assistant's optional
`continuation` with its calls.

## Video generation and image editing

For [Seedance 2.6](https://github.com/hoobnn/modelbay/blob/main/packages/ark/README.md#seedance-video-generation),
use `video.generate` with `ark:doubao-seedance-2-6-261215` and `ARK_API_KEY`.
The `seedance` alias still selects 2.5. Both support 4K output.

For [multi-turn OpenAI edits](https://github.com/hoobnn/modelbay/blob/main/packages/openai/README.md#continuing-an-image-edit),
use `image.generate`. GPT Image 2.6 Sunburst can resume a saved edit with
`input.extra.previous_request_id` and a new prompt. Sunburst and Flare also
accept the last image and its matching `input.extra.encrypted_edit_state`.

## Seed Audio 1.5

With `ARK_API_KEY`, select the Ark model explicitly. Use `mb.generate` for
`audio.music` or `audio.sfx`, and `mb.native` for all four tasks including
prompt-free video dubbing. Set the model once, outside `params`.

```ts
const model = 'ark:doubao-seed-audio-1-5-261128'
const clip = await mb.generate({
  model,
  capability: 'audio.sfx',
  input: { prompt: 'Four seconds of gentle rain in a forest.' },
})
const stems = await mb.native({
  model,
  op: 'audio-generation',
  params: { separate_audio: 'https://example.org/mix.wav', prompt: 'Separate speech and background music.' },
})
```

The call completes synchronously. See the [Ark audio guide](https://github.com/hoobnn/modelbay/blob/main/packages/ark/README.md#seed-audio-15)
for reference inputs, dubbing, track labels and subtitle outputs.

## Alibaba Cloud Bailian and Qwen Token Plan

Use `bailian-plan:` with `BAILIAN_TOKEN_PLAN_API_KEY` or `qwen-plan:` with
`QWEN_TOKEN_PLAN_API_KEY` in interactive coding and agent tools. An explicit
prefix keeps requests on that subscription. The pay-per-use channel is `bailian:`.
Read `mb.registry.list(undefined, 'qwen-plan')` to inspect the catalog.
Channel entries mark team-only models with `teamOnly`. Qwen Token Plan serves
both personal and team subscriptions in China (Beijing) only.

```ts
import { createModelbay } from 'modelbay'

const mb = createModelbay()
const answer = await mb.native({
  model: 'qwen-plan:decision-model',
  op: 'decision',
  params: {
    state: '登录按钮没有反应',
    questions: {
      report: {
        type: 'choice',
        instructions: '判断反馈类型',
        criteria: { bug: '功能异常', request: '新功能建议' },
      },
    },
  },
})
```

See the [Token Plan guide](https://github.com/hoobnn/modelbay/blob/main/packages/bailian/README.md#token-plan)
for chat, images, video, speech synthesis, transcription and the Node voice session.

## Keys

Keys are supplied by the host and are never stored, logged or printed by the
SDK. The environment variable names come from each platform's descriptor
(`PLATFORMS[i].secrets`). The table lists alternatives per platform. Each key
only authorizes its own channel.

| Platform        | Variables                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| Volcengine Ark  | `ARK_API_KEY`, or `ARK_AGENT_PLAN_API_KEY`                                                               |
| Alibaba Bailian | `BAILIAN_API_KEY` (alias `DASHSCOPE_API_KEY`), `BAILIAN_TOKEN_PLAN_API_KEY` or `QWEN_TOKEN_PLAN_API_KEY` |
| MiniMax         | `MINIMAX_API_KEY`                                                                                        |
| Doubao Speech   | `DOUBAO_API_KEY`, or `DOUBAO_APP_ID` + `DOUBAO_ACCESS_TOKEN`                                             |
| OpenAI          | `OPENAI_API_KEY`, or `OPENAI_COMPATIBLE_API_KEY`                                                         |
| DeepSeek        | `DEEPSEEK_API_KEY`                                                                                       |

## Platform-specific exports

Each platform's own exports (adapter factories, model declarations, options)
are on a subpath; Node-only helpers are on `<platform>/node`:

```ts
import { createArkAdapter, models } from 'modelbay/ark'
import { uploadReferenceVideo } from 'modelbay/ark/node'
```

Subpaths: `modelbay/ark`, `modelbay/bailian`, `modelbay/minimax`,
`modelbay/doubao-speech`, `modelbay/openai`, `modelbay/deepseek`, and `/node` for
`ark`, `bailian`, `doubao-speech`, `openai`. The root entry also exposes each platform as a
namespace (`ark`, `bailian`, `minimax`, `doubaoSpeech`, `openai`, `deepseek`).

## Node-only capabilities

The root entry is runtime-agnostic. On Node, `modelbay/node` loads each
platform's `modelbay/<platform>/node` extension (object-storage upload, `sharp`
mask processing, WebSocket ASR, ...) and injects it:

```ts
import { createModelbay } from 'modelbay'
import { nodeAdapters } from 'modelbay/node'

const mb = createModelbay({ adapters: await nodeAdapters() })
```

## Design notes

- Default models are selected only through `ModelRegistry.defaultFor()` /
  `selectDefaultModel()` and only from `active` declarations.
- Outputs can include text, JSON, tool calls or media. The host handles file downloads and persistence.
- Library code contains no `console.*`; progress and usage are reported through
  `ModelbayHooks`.
- `fetch` can be injected through `createModelbay({ fetch })`, which makes the
  whole path testable with recorded fixtures and no network.

DeepSeek requires `DEEPSEEK_API_KEY` (optional `DEEPSEEK_BASE_URL`); see
[DeepSeek](https://github.com/hoobnn/modelbay/blob/main/packages/deepseek/README.md) for normalized chat and standalone application APIs.
