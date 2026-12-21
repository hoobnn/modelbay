# @modelbay/cli

Command-line interface for [Modelbay](https://github.com/hoobnn/modelbay). The command name is
`modelbay`.

MIT licensed.

## Install

```sh
pnpm add -D @modelbay/cli zod
# or run without installing globally:
pnpm dlx @modelbay/cli models
```

Use `pnpm exec modelbay` after a local installation. Listing models and
capabilities works offline without credentials. Set the selected channel's key
before using `generate`. The [SDK key table](https://github.com/hoobnn/modelbay/blob/main/packages/modelbay/README.md#keys)
lists the environment variables.

## Commands

| Command                                                                       | Description                                                         |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `modelbay models [platform]`                                                  | List models with their lifecycle status                             |
| `modelbay capabilities`                                                       | List normalized capabilities                                        |
| `modelbay doctor`                                                             | Check key configuration. **Never prints key values**                |
| `modelbay generate --capability <cap> --prompt <text> [--model <ref>]`        | Run a generation through the aggregation entry                      |
| `modelbay generate --native audio-generation --model <ref> --params '<json>'` | Run an audio task and print the full result as JSON                 |
| `modelbay generate --native decision --model <ref> --params '<json>'`         | Run a structured decision and print the response                    |
| `modelbay generate --capability <cap> --model <ref> --input '<json>'`         | Pass an SDK input object for multimodal generation or transcription |
| `modelbay help`                                                               | Show usage                                                          |

`models` prints the canonical ID, lifecycle and capabilities. Filter by channel
(e.g. `ark-plan`) or the canonical vendor prefix. The list includes archived
declarations for reference. `doctor` checks for configured variables locally
without validating a key against the provider.

`generate` turns `--prompt` into one user message for `text.chat`, a `text`
field for `audio.speech`, or a `prompt` for `image.generate`, `video.generate`,
`audio.music` and `audio.sfx`. Choose `channel:model-id` to target a billing
channel explicitly. Canonical IDs and aliases are also accepted. Without
`--model`, the SDK selects the registry default independently of available keys.

Filtering `models ark` only changes the listing. The displayed canonical ID
`volc/deepseek-v4.1-flash-1214` still selects Agent Plan when passed to
`generate`. Choose the channel explicitly with one of these flags.

- Use `--model ark:deepseek-v4-1-flash-261214` with `ARK_API_KEY` for pay-per-use.
- Use `--model ark-plan:deepseek-v4.1-flash-1214` with `ARK_AGENT_PLAN_API_KEY` for Agent Plan.

```sh
pnpm exec modelbay models ark
pnpm exec modelbay doctor
# ARK_API_KEY
pnpm exec modelbay generate --capability image.generate --prompt "a cat" --model ark:doubao-seedream-5-5-261028
# DOUBAO_API_KEY
pnpm exec modelbay generate --capability audio.speech --prompt "你好，世界" --model doubao-speech:seed-tts-2.0
```

## Token Plan

Use `bailian-plan` with `BAILIAN_TOKEN_PLAN_API_KEY` or `qwen-plan` with
`QWEN_TOKEN_PLAN_API_KEY` from an interactive coding or agent tool.
`models` lists channel-specific restrictions. For speech, references and other
structured inputs, pass a JSON object with `--input` and an explicit `--model`.
Use public URLs for remote assets.

```sh
modelbay models qwen-plan
modelbay generate --capability text.chat --model bailian-plan:auto --prompt "Explain this diff"
modelbay generate --capability audio.speech --model qwen-plan:qwen-audio-3.0-tts-plus --input '{"text":"你好","voice":"longanhuan_v3.6"}'
modelbay generate --capability audio.transcribe --model bailian-plan:qwen-audio-3.0-asr-flash --input '{"audio":{"kind":"audio","assetId":"https://example.com/sample.wav"}}'
modelbay generate --native decision --model qwen-plan:decision-model --params '{"state":"登录失败","questions":{"issue":{"type":"noul","instructions":"这是故障报告吗？"}}}'
```

See the [Token Plan guide](https://github.com/hoobnn/modelbay/blob/main/packages/bailian/README.md#token-plan) for supported inputs and plan limits.

## Ark Seed Audio 1.5

Set `ARK_API_KEY`. Use one JSON object for the audio parameters, with the
model supplied separately. Each command sends a separate paid request.
Replace the example URLs with public files or authorized TOS objects.
The CLI returns file URLs, track labels and usage in JSON.

```sh
model=ark:doubao-seed-audio-1-5-261128
modelbay generate --native audio-generation --model "$model" --params '{"prompt":"Four seconds of birdsong."}'
modelbay generate --native audio-generation --model "$model" --params '{"prompt":"Score the scene.","reference_video":"https://example.org/scene.mp4","include":["video_url"]}'
modelbay generate --native audio-generation --model "$model" --params '{"prompt":"Separate voice and music.","separate_audio":"https://example.org/mix.wav"}'
modelbay generate --native audio-generation --model "$model" --params '{"dubbing_video":"tos://your-bucket/demo.mp4","dubbing_config":{"target_language":"en"},"include":["video_url","subtitles.srt","subtitles_source.srt"]}'
```

## Exit codes

- `0` — success, or `doctor` found at least one fully configured platform.
- `1` — parse error, unsupported capability, a failing generation, or `doctor`
  found no configured platform.

## Using a custom executor

Programmatic callers can pass `createCliDeps(createModelbay({ executor }))` to
`runCli(argv, io, deps)`. Import `createCliDeps` and `runCli` from `@modelbay/cli`
and `createModelbay` from `modelbay`. Listing models or capabilities does not
load the default AI SDK providers.

## Design notes

- `src/index.ts` is a re-export barrel. The command parsing and dispatch logic
  lives in `src/commands.ts`, which contains no `console.*` and no runtime
  imports of the SDK; `runCli()` receives its I/O and data sources through
  injection, which keeps it unit-testable without network access.
- `src/deps.ts` adapts the SDK entry into the data sources the command layer
  needs; `src/main.ts` wires argv, output channels and exit codes together.
- `src/bin/modelbay.ts` is the bin entry and is the only module that touches
  `process.stdout` / `process.stderr` / `process.argv`.
- The CLI prints text, JSON, media URLs or byte counts. It does not save generated files.
