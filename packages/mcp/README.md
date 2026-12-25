# @modelbay/mcp

MCP tools and stdio servers for [Modelbay](https://github.com/hoobnn/modelbay). MIT licensed.

`@modelbay/mcp` derives tools from Modelbay's declarations and serves them over stdio. Each
connection also publishes [Agent Skills](https://agentskills.io/) for its available workflows.

## Command

Run it without arguments to serve every platform that has a key, or name one platform:

```sh
npx -y @modelbay/mcp                # all configured platforms, one tool per task
npx -y @modelbay/mcp ark            # Ark only, with all of its own tools
```

### All platforms in one connection

The tool list stays the same size however many models are declared:

- `find_models` filters by task, vendor, keyword, feature, duration and resolution. Without
  arguments it returns an overview, including platforms with a missing key.
- `describe_model` returns one model's limits, voices and model-specific `options`.
- `chat`, `generate_image`, `generate_video`, `edit_video`, `animate_portrait`,
  `generate_speech`, `generate_audio`, `transcribe_audio`, `clone_voice`, `design_voice`,
  `embed` and `rerank` take a `model`, common parameters and `options`.
- `list_voices` lists the cloned and designed voices in your accounts across platforms, or checks one
  voice by ID.
- `get_job` checks a task or fetches its files again. Job IDs carry their channel, such as
  `ark:cgt-…`, and stay valid after reconnecting.

A parameter that the selected model does not support is rejected before the request. The server
never picks or switches a billed model for you. To make `model` optional, set a default per task:

```sh
MODELBAY_MCP_DEFAULT_MODELS=image=ark:doubao-seedream-5-5-261028,chat=openai:gpt-6.3-astra modelbay-mcp
```

Tools that only one platform offers, such as podcasts, meeting notes and translation, are included
with a platform prefix, for example `doubao_speech_generate_podcast`. To shorten the list for a client
that loads every tool up front, set `MODELBAY_MCP_PLATFORM_TOOLS` to the `platform.tool` or platform
names to keep, or to `none`. Tools that delete or rewrite data need the `management` group.

### One platform per connection

Pass the platform as the first argument. The rest of this guide describes these platform tools;
keys, output directories, groups and Skills work the same way in both modes.

| Platform        | Argument        | Keys for provider calls                                                                                  |
| --------------- | --------------- | -------------------------------------------------------------------------------------------------------- |
| Volcengine Ark  | `ark`           | `ARK_API_KEY`, or `ARK_AGENT_PLAN_API_KEY`                                                               |
| MiniMax         | `minimax`       | `MINIMAX_API_KEY`                                                                                        |
| Alibaba Bailian | `bailian`       | `BAILIAN_API_KEY` (alias `DASHSCOPE_API_KEY`), `BAILIAN_TOKEN_PLAN_API_KEY` or `QWEN_TOKEN_PLAN_API_KEY` |
| Doubao Speech   | `doubao-speech` | `DOUBAO_API_KEY`, or `DOUBAO_APP_ID` + `DOUBAO_ACCESS_TOKEN`                                             |
| OpenAI          | `openai`        | `OPENAI_API_KEY`                                                                                         |
| DeepSeek        | `deepseek`      | `DEEPSEEK_API_KEY`                                                                                       |

Ark has two billing channels. Prefix the model with `ark-plan:` to use the Agent Plan
(`ARK_AGENT_PLAN_API_KEY`, `/api/plan/v3`) and `ark:` for pay-per-use (`ARK_API_KEY`). A model
without a prefix goes to the channel it is declared in, preferring pay-per-use when both keys are
set. With only a plan key configured, the MCP service defaults to the plan channel.
For compatibility, both `deepseek-v4.1-flash-1214` and its canonical ID
`volc/deepseek-v4.1-flash-1214` still require the plan key. Use `ark:deepseek-v4-1-flash-261214`
for pay-per-use or `ark-plan:deepseek-v4.1-flash-1214` for Agent Plan.

Ark `generate_audio` uses Seed Audio 1.5 with `ARK_API_KEY`. A plan-only
connection omits this tool. Use `prompt` alone or with references, add
`separate_audio` for stems, or supply `dubbing_video` and `dubbing_config`
without a prompt. Use `out_dir` to save every track, video and subtitle.
The call returns files directly without a job ID. See the [parameter guide](https://github.com/hoobnn/modelbay/blob/main/packages/ark/README.md#seed-audio-15).

Run `modelbay-mcp bailian` for either [Token Plan](https://github.com/hoobnn/modelbay/blob/main/packages/bailian/README.md#token-plan).
Choose `bailian-plan:` for Alibaba Cloud Bailian or `qwen-plan:` for the Qwen AI Platform.
Use the matching key in interactive coding and agent tools. With multiple keys, the default
channel for shared models is pay-per-use, then Bailian Plan, then Qwen Plan.
Specify the prefix to choose a channel explicitly. `list_declared_models` reports `agentOnly`,
`teamOnly` and the available channels for each model.

The plan tools include `chat`, `generate_image`, `generate_video`, `speech_to_text`,
`text_to_speech` and `make_decision`. For speech synthesis specify both `model`
(e.g. `qwen-plan:qwen-audio-3.0-tts-plus`) and `voice`. Use `get_job` for video results.
The SDK provides full-duplex voice through a dedicated Node session.

The platform list, key names and aliases come from each platform package's `PlatformDescriptor`;
`modelbay-mcp --help` prints the available platforms. Keys are supplied by the
host through environment variables. Local discovery, help and `list_declared_models` work
without a key. Calls that need a provider check for missing credentials before submission.
The installed server's `tools/list` shows the available tools. For example, MiniMax `chat`
uses Chat Completions and accepts `prompt`, `history`, `images` and model-specific reasoning options.
For MiniMax function calls, use the [SDK example](https://github.com/hoobnn/modelbay/blob/main/packages/minimax/README.md#function-tools-in-the-sdk).
MiniMax MCP `chat` returns a final answer and rejects custom tools, including those in `parameters`.

### Node-only capabilities

Some capabilities need Node-only implementations (object-storage uploads, `sharp` mask
processing). They live in the platform packages' optional subpaths and are loaded and injected
automatically at launch through `modelbay/node` (each subpath exports `nodeOptions`):

| Platform | Subpath                       | Injected option                                   | Capability                                                   |
| -------- | ----------------------------- | ------------------------------------------------- | ------------------------------------------------------------ |
| Ark      | `modelbay/ark/node`           | `uploadVideo`, `transcribePlan`, `listPlanModels` | video reference upload, plan ASR, plan model list            |
| Bailian  | `modelbay/bailian/node`       | `edit`, `process`                                 | `image.edit`, `image.process`                                |
| Doubao   | `modelbay/doubao-speech/node` | `asr`, `interpretation`                           | streaming ASR, simultaneous interpretation                   |
| OpenAI   | `modelbay/openai/node`        | `editMask`                                        | SDK mask conversion. MCP `generate_image` accepts references |

The optional peer dependencies (`@volcengine/tos-sdk`, `sharp`, `ws`) are imported lazily inside
those subpaths, so a missing dependency never stops the server from starting — the call that needs
it fails with an explicit "install X" error instead. When a subpath cannot be loaded at all, the
adapter is created without that option and the affected capability reports which subpath to inject.

Ark's reference-video upload additionally needs the storage configuration, read from the same
environment: `ARK_REFERENCE_STORAGE` (`tos` / `oss` / `cos` / `s3`), `ARK_REFERENCE_BUCKET`,
`ARK_REFERENCE_REGION`, and optionally `ARK_REFERENCE_ENDPOINT` and `ARK_REFERENCE_PATH_STYLE`,
plus the key pair `ARK_TOS_ACCESS_KEY` / `ARK_TOS_SECRET_KEY`. These are optional: without them the
server still starts and only the video-reference path is unavailable.

## Startup time

The `modelbay-mcp` and `modelbay` commands store compiled code in Node's
[compile cache](https://nodejs.org/api/module.html#module-compile-cache), a directory under the
system temporary directory, so later launches start faster. Set `NODE_COMPILE_CACHE` to choose
another directory or `NODE_DISABLE_COMPILE_CACHE=1` to turn it off.

## Reducing context use

The stdio server lists concise descriptions by default. It keeps tool names,
input constraints, defaults and annotations. To look up details locally, use
`get_tool_help` with `tool` and optionally `include_schema: true`. Filter
`list_declared_models` with `capability`, `channel` or a case-insensitive
`keyword` to avoid loading the entire catalog.

To narrow a connection further, set `MODELBAY_MCP_TOOLS` before starting it.
For asynchronous tasks, include the tools you need to check progress and
recover results.

```sh
MODELBAY_MCP_TOOLS=chat modelbay-mcp bailian
MODELBAY_MCP_TOOLS=generate_video,get_job,recover_job,list_jobs modelbay-mcp ark
```

Tool selection also limits calls and Skill references. The `core` group keeps
`get_tool_help` and `list_declared_models`. Tool selection cannot enable a
disabled group or channel. Leave the variable unset to keep all enabled tools.
For inline model lists and detailed descriptions, set
`MODELBAY_MCP_TOOL_DETAIL=full`. Reconnect after changing the environment.
Embedded callers can pass `tools` to `generateTools()` and
`toolDetail: 'compact'` to `createHandlers()`. Their defaults retain full detail.

For large media results, use an [output directory](#output-directory) to
return file paths instead of inline media.

## Tool groups

`MODELBAY_MCP_GROUPS` accepts a comma-separated list of groups. The selection applies to
tool calls, help, discovery and Skill references.

| Group        | Default | Contents                                                              |
| ------------ | ------- | --------------------------------------------------------------------- |
| `core`       | yes     | generation, uploads, queries for voices, tasks and files, local tools |
| `realtime`   | no      | reserved for realtime sessions, currently empty                       |
| `management` | no      | delete video tasks or DeepSeek files, edit hotword tables             |
| `node`       | no      | tools whose adapter requires Node helpers, currently empty            |

For example, `MODELBAY_MCP_GROUPS=core,management modelbay-mcp minimax` adds `delete_video_task`.
Account administration, such as API keys, orders, quotas and balances, is out of scope.

## Skills over MCP

Connect a platform with the command above. Clients that support the [MCP Skills extension](https://skills.extensions.modelcontextprotocol.io/)
can discover the Skills from the server and load them when needed. Each Skill has a `SKILL.md`
and a `references/tools.md` derived from the same tools exposed by `tools/list`.

Workflows cover model selection, image and video generation, audio, transcription, voice creation
and async job recovery. A workflow appears when the connection exposes one of its entry tools.
The platform, `MODELBAY_MCP_GROUPS` and `MODELBAY_MCP_TOOLS` select which tools appear in its reference.

When several platforms are connected, each one publishes its own copy of the Skills. Set
`MODELBAY_MCP_SKILLS` to a comma-separated list of Skill names to choose which ones a connection
publishes, or to `none` to publish no Skills. Tools are not affected. Leave it unset to publish all.

```sh
MODELBAY_MCP_SKILLS=modelbay-video,modelbay-audio modelbay-mcp minimax
MODELBAY_MCP_SKILLS=none modelbay-mcp ark
```

See [Claude Code’s supported setups](https://code.claude.com/docs/en/mcp#where-mcp-skills-are-supported) for session, model and connection requirements.
Clients can also browse the Skill files through standard MCP resources.

## Output directory

File results are saved when a call passes `out_dir` (or `output_directory`). Set
`MODELBAY_MCP_OUT_DIR` to save every call that doesn't: files go to `<dir>/<platform>`, for example
`MODELBAY_MCP_OUT_DIR=~/Downloads/modelbay` saves Ark results under `~/Downloads/modelbay/ark`.
Without either, images and audio come back as MCP `image` / `audio` blocks.

For [Codex stdio servers](https://developers.openai.com/codex/mcp), include the key
name and any output-directory or tool-group variables you want to forward in
`env_vars`. For example, if both variables are set in your shell, add this to
`~/.codex/config.toml`.

```toml
[mcp_servers.modelbay]
command = "npx"
args = ["-y", "@modelbay/mcp"]
env_vars = ["ARK_API_KEY", "OPENAI_API_KEY", "MODELBAY_MCP_OUT_DIR"]
```

## How tools are generated

- Each platform package defines its tools in `src/mcp/tools.ts` (`ToolSpec[]`): field shapes,
  platform switches and parameter descriptions, plus routing hints (`capability`, `native`,
  `nature`, `group`, `modelParams`). No model IDs, limits, defaults or lifecycle strings.
- The **model part** of each `inputSchema` — model IDs, defaults, per-model limits and lifecycle
  notices — is derived at startup from the platform's `ModelDeclaration`s via `@modelbay/core`.
  Editing a declaration changes the generated tools; nothing is hardcoded.
- `annotations` are derived from the tool's `nature` (`generate` / `query` / `mutate` / `local` /
  `realtime`).
- Common names include `chat`, `generate_image` and `get_job`. Platform-specific
  tools can differ, such as DeepSeek `synthesize_speech` and Ark `embed`.

See [`docs/mcp.md`](https://github.com/hoobnn/modelbay/blob/main/docs/mcp.md) for tool generation and Skill authoring details in Chinese.

## JSON-RPC methods

`server/discover` provides discovery for MCP `2026-07-28`. Clients on earlier protocol revisions
use `initialize`. Both can call `ping`, `tools/list`, `tools/call`, `skills/list`, `skills/get`,
`resources/list` and `resources/read`. `resources/templates/list` and `prompts/list` return empty
lists. Stdio accepts newline-delimited JSON and `Content-Length` frames and responds using the same
framing as the request. Logs go to **stderr**.

`tools/call` routes to `PlatformAdapter.submit` (normalized capabilities) or
`PlatformAdapter.native` (single-platform ops); local introspection tools are answered in-process.

## Programmatic use

Install `@modelbay/mcp`, `modelbay` and `zod` for this example.

```ts
import { generateTools, listTools, MCP_TOOL_GROUPS } from '@modelbay/mcp'
import { arkAdapter } from 'modelbay/ark'

const set = generateTools('ark', { adapter: arkAdapter }) // or pass a PlatformDescriptor
const tools = listTools(set, MCP_TOOL_GROUPS.all) // every tool, including optional groups
```

When hosting the stdio server, pass `{ executor }` to `startUnifiedServer()` or `startServer(key)` to use a
partial `ModelExecutor` from `modelbay`. Each server keeps its own overrides.
Tool and skill discovery can run without loading the default AI SDK providers.

## Testing

`vp test run packages/mcp` runs the parity tests against the frozen tool-list snapshots in
`test/baselines/` (59 tools), a real stdio smoke test (child process + pipes), and unit tests for
schema derivation, group switches, routing and error paths.
