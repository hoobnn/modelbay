# Modelbay

[简体中文](README.zh-CN.md) · **English**

[![npm](https://img.shields.io/npm/v/modelbay)](https://www.npmjs.com/package/modelbay)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Modelbay is an open-source (MIT) TypeScript SDK, MCP server and CLI that give you one interface to Chinese and global AI model platforms: Volcengine Ark (Doubao, Seedream, Seedance), Alibaba Cloud Bailian / DashScope (Qwen, Wan), MiniMax, Doubao Speech, OpenAI and DeepSeek. It covers chat, image, video, speech and music generation, and handles async job polling for you.

Install the SDK with `npm i modelbay zod`, or add an MCP server to Claude Code, Codex, Cursor or Claude Desktop with `npx -y @modelbay/mcp`. Packages are on npm as [`modelbay`](https://www.npmjs.com/package/modelbay), `@modelbay/mcp` and `@modelbay/cli`. Design decisions live in [`docs/decisions/`](docs/decisions/).

Modelbay loads the [Vercel AI SDK](https://ai-sdk.dev/docs) on demand for standard chat,
tool calls, structured output and supported image and video requests. It adds
routing for Ark Agent Plan, Bailian Token Plan and Qwen Token Plan, validates
media against model limits, and tracks jobs by their original channel and task ID.

The [execution interface](packages/modelbay/README.md#replace-an-operation) lets you
replace chat, images, video submission, embeddings or event decoding per client.
Browsing the model registry and starting MCP servers do not load AI SDK modules.

One TypeScript implementation serves the SDK, the MCP servers and the CLI.
Model parameters, limits, defaults and lifecycle states are
declared as data; the MCP tool schemas and UI forms are derived from those
declarations, so an upstream change only needs one edit.
The platform registry exposes model declarations directly for documentation audits and MCP
discovery. SDK, CLI and MCP requests share the platform adapters for execution.

## Packages

Three packages are published to npm:

| Package         | Role                                                                      |
| --------------- | ------------------------------------------------------------------------- |
| `modelbay`      | The SDK: core API, `createModelbay()`, platform registry, `modelbay/node` |
| `@modelbay/mcp` | MCP tools and on-demand Skills through `modelbay-mcp [platform]`          |
| `@modelbay/cli` | CLI, command name `modelbay`                                              |

Platform-specific exports live on subpaths of `modelbay`: `modelbay/ark`,
`modelbay/bailian`, `modelbay/minimax`, `modelbay/doubao-speech`,
`modelbay/openai`, `modelbay/deepseek`, plus `modelbay/<platform>/node` for Node-only helpers.

Inside the repo, `@modelbay/core`, `@modelbay/shared` and the six platform
packages stay separate private workspace packages that keep the layering honest;
`modelbay` bundles them at build time. All packages are ESM-only, MIT licensed,
and share one version number (changesets fixed group).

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

Use `channel:model-id` to select a billing channel, such as
`ark-plan:doubao-seedream-5.5` with `ARK_AGENT_PLAN_API_KEY`, or `bailian-plan:` /
`qwen-plan:` for [Bailian and Qwen Token Plan](packages/bailian/README.md#token-plan)
(served via `modelbay-mcp bailian`). If you omit `model`, the SDK and CLI choose an
active default from the registry independently of the keys you have configured, so
supply the key for the selected channel.

For other capabilities, pass `video.generate` with `input.prompt`, or `audio.speech`
with `input.text` (for example `doubao-speech:seed-tts-2.0`).

Platform and SDK guides:

- **Volcengine Ark**: [Seed Audio 1.5](packages/ark/README.md#seed-audio-15) (text and reference generation, stem separation, video dubbing with subtitles) and [Seedance video generation](packages/ark/README.md#seedance-video-generation).
- **Alibaba Cloud Bailian**: [Token Plan](packages/bailian/README.md#token-plan) (`bailian-plan:` / `qwen-plan:`) and pinned model snapshots.
- **OpenAI**: [Multi-turn image edits](packages/openai/README.md#continuing-an-image-edit) using a saved request ID or encrypted edit state.
- **DeepSeek**: Normalized chat and standalone application APIs (search, fetch, files, OCR, ASR and TTS) via [`modelbay/deepseek`](packages/deepseek/README.md) and `modelbay-mcp deepseek`.
- **MiniMax**: [Function calls in the SDK](packages/minimax/README.md#function-tools-in-the-sdk).
- **SDK reference**: [Full API and key names](packages/modelbay/README.md), and [selecting a billing channel](packages/modelbay/README.md#selecting-a-chat-model).

## Skills over MCP

Each Modelbay MCP connection publishes workflows for its available tools. A client that supports [SEP-2640](https://skills.extensions.modelcontextprotocol.io/) can discover those Skills and load their tool references on demand. Connect a platform to use its workflows for tasks such as choosing a model, generating a video, or recovering an existing job. See [MCP setup](packages/mcp/README.md#skills-over-mcp).

## CLI

Run `npx -y @modelbay/cli models ark` without installing the CLI, or install it
in your project with `npm i -D @modelbay/cli zod` and run the examples below.
The first three commands read the local catalog and configuration. Only
`generate` calls a provider.

```sh
npx modelbay models ark
npx modelbay capabilities
npx modelbay doctor
npx modelbay generate --capability image.generate --prompt "a cat" --model ark:doubao-seedream-5-5-261028
```

## FAQ

**What is Modelbay?** A TypeScript SDK, MCP server and CLI for Volcengine Ark, Alibaba Bailian, MiniMax, Doubao Speech, OpenAI and DeepSeek. One implementation serves all three entry points, driven by a single set of model declarations.

**How do I use it in Claude Code, Codex, Cursor or Claude Desktop?** Add one MCP server that runs `npx -y @modelbay/mcp` and pass your platform keys through its environment, for example `ARK_API_KEY` and `OPENAI_API_KEY`. It serves every platform that has a key, with one tool per task and model search on demand. To serve a single platform with all of its own tools, add the platform name (`ark`, `minimax`, `bailian`, `doubao-speech`, `openai` or `deepseek`). See [`packages/mcp/README.md`](packages/mcp/README.md).

**Which platforms and capabilities are supported?** Ark, Bailian, MiniMax, Doubao Speech, OpenAI and DeepSeek; chat, image generation and editing, video generation, speech, music, voice cloning and design, and transcription, depending on the platform. Run `modelbay models` or `modelbay capabilities` for the current list, or see the [goals](docs/goals.md).

**Is it free? Which license?** Free and open source under the MIT license. Model usage is billed by each platform on your own account.

**Where do API keys go?** The host supplies them through `createModelbay({ secrets })` or environment variables such as `ARK_API_KEY`, `BAILIAN_API_KEY` (alias `DASHSCOPE_API_KEY`), `MINIMAX_API_KEY`, `DOUBAO_API_KEY` (or `DOUBAO_APP_ID` + `DOUBAO_ACCESS_TOKEN`), `OPENAI_API_KEY` and `DEEPSEEK_API_KEY`. The SDK never stores or prints them.

**Does it run outside Node?** The root `modelbay` entry only uses APIs available in Node, Bun, Deno and browsers; Node-only helpers are under the `modelbay/node` subpath.

**When should I use something else?** If you only call one platform and need every vendor-specific feature, that vendor's official SDK is the more direct choice. Modelbay is for working across several platforms, or exposing them as MCP tools.

## Development

`pnpm verify` runs the full check: dedupe, lint, typecheck, tests with
per-package coverage, an offline check of every declaration's official source,
build, and package/license/core-runtime checks. Adding a model, platform,
capability or MCP tool is described in [`docs/extending.md`](docs/extending.md);
conventions are in [`docs/engineering.md`](docs/engineering.md).

Releases are manual and maintainer-approved. A daily job fetches each platform's
official docs, reconciles model lists and deprecation notices against the
declarations in both directions, tracks gaps in an issue, and opens a draft PR
for lifecycle patches ([`docs/upstream.md`](docs/upstream.md), in Chinese).

MIT © ikuyu
