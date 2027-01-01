# @modelbay/mcp

## 0.10.4

### Patch Changes

- d156d4d: 按 2027-01-01 的官方文档同步百炼。

  - 新增 `qwen-image-3.5`，按量、百炼套餐和千问套餐都可用。最多 10 张参考图，支持持续编辑（`consistent_edit`）和透明背景（`force_rgba`），不支持反向提示词。
  - 新增 `bailian:qwen-audio-4-tts`，可指定合成时长（`duration`），也可组合两个复刻音色的音色与韵律。支持声音复刻，不支持声音设计。
  - 新增 `bailian:qwen-audio-4-asr`，支持 153 个语种和说话人分离（`diarization_enabled`）。
  - `language` 接受 `zh-sh`、`zh-cmn-tw` 这类方言和口音代码。
  - 修复 Qwen-Audio-TTS 和 CosyVoice 忽略 `speed` 的问题，现在会换算成官方的 `rate`。
  - 修复 MCP 合成语音时丢弃平铺专属参数（如 MiniMax 的 `emotion`）的问题。
  - 更正 `kimi-k3.1-pro` 的说明，官方现已支持视频输入。

- Updated dependencies [d156d4d]
  - modelbay@0.10.4

## 0.10.3

### Patch Changes

- 9b0cca1: - 方舟 Seedream 5.5 自定义像素上限提高到 2880x2880（总像素 8294400），可直接出 3840x2160。
  - 方舟 Seedream 5.0 Pro / Flash 声明 `background`，可基于一张带透明通道的参考图输出透明 PNG。
  - 方舟 Seedance 2.x 不支持离线推理，移除 `service_tier`；传入时会在请求前报错。
  - 方舟 `kimi-k3-1-pro-261024` 只接受固定的 `temperature` 和 `top_p`，不再发送这两个参数。
  - 方舟按量对话模型的上下文与输出上限统一按 K = 1024 换算。
  - 方舟套餐 `glm-5.4` 支持看图。
  - 方舟联网搜索新增 `filters`（站点与权威性过滤）和 `time_range`（发布时间范围），仅在来源为 `doubao` 时生效。
  - 豆包录音文件识别极速版按官方要求只接受 WAV、MP3、OGG OPUS。FLAC 和 M4A 请先转换格式。
- 3ecea12: 按 2026-12-30 的官方文档同步方舟和 MiniMax。

  - 方舟按量渠道新增 Kimi K3.2 Flash（`ark:kimi-k3-2-flash-261221`），支持看图、工具调用、结构化输出和联网搜索。不带前缀的 `kimi-k3.2-flash` 仍走套餐。
  - 方舟 Agent Plan 新增 Seed Audio 1.5（`ark-plan:doubao-seed-audio-1.5`），需 Large 及以上套餐。只配套餐密钥时，MCP 也提供 `generate_audio`。
  - 方舟视频翻配新增 `dubbing_config.loudness_mode`，可让译制音频与源视频响度一致。
  - MiniMax M4 支持 `toolChoice: 'required'` 和 `parallel_tool_calls`，结构化输出会启用官方的 JSON 对象模式。其他 MiniMax 对话模型不支持强制调用工具。

- 8a37a78: - MCP 和 CLI 启动更快：能力参数 schema 只转换一次，命令行入口使用 Node 的编译缓存（可用 `NODE_DISABLE_COMPILE_CACHE=1` 关闭）。
  - 统一 MCP 入口按工具和模型复用参数校验器，不再每次调用都重新编译。
  - 素材的 Base64 编解码优先用运行时的原生实现，没有时分块编码。
  - 百炼和方舟的多个本地参考素材同时上传，顺序和提交前的检查不变。
- 8a37a78: - 百炼新增可灵 4.5 Preview、4.0 Flash 和 4.0 Flash 全能参考视频。4.5 Preview 可先出 480P 样片，再用返回的 `draft_id` 转成 1080P 正片。
  - 百炼新增 HappyShrimp 2.0 音乐生成（`audio.music`，MCP 工具 `generate_music`），支持自定义歌词和最多 3 条参考音频，需要业务空间专属域名。
- 9b0cca1: 按 2026-12-25 的官方文档同步 MiniMax、DeepSeek 和 OpenAI。

  - MiniMax H3 系列视频支持用 `audio` 选择是否生成音频；H3、H3-Highspeed 和 H3-Lite 可以只传尾帧，H3-Max 的尾帧须与首帧成对；H3-Max 新增 `prompt_expansion_mode`。
  - MiniMax H3 参考模式省略画幅时按官方默认用 `adaptive`，由参考素材决定比例；H3-Lite 不支持，仍用 16:9。
  - MiniMax 视频再生成的 `parameters` 支持 `generate_audio`。
  - DeepSeek 联网搜索的 `query` 和 `ori_question` 上限改为 10000 字符。
  - OpenAI 对话的默认模型改为 `openai:gpt-6.3-astra`。它不支持 `ultrafast`，需要该档位时请显式选择 `openai:gpt-6.2-astra`。

- Updated dependencies [9b0cca1]
- Updated dependencies [8a37a78]
- Updated dependencies [3ecea12]
- Updated dependencies [8a37a78]
- Updated dependencies [8a37a78]
- Updated dependencies [9b0cca1]
  - modelbay@0.10.3

## 0.10.2

### Patch Changes

- Updated dependencies [a16a4c0]
- Updated dependencies [4052499]
  - modelbay@0.10.2

## 0.10.1

### Patch Changes

- f00aca5: `find_models` without arguments now starts with the enabled platforms and their channels. Previously clients had to infer them from repeated searches.
- Updated dependencies [f00aca5]
  - modelbay@0.10.1

## 0.10.0

### Minor Changes

- b4da8d7: Keep the scope to model calls and the resources they use. Account administration is removed:

  - Doubao Speech: the `speech_console` tool, the `console-management` native operation and its signing helpers (`consoleAction`, `signedHeaders`, `CONSOLE_VERSIONS` and related exports). `VOLC_ACCESS_KEY_ID` and `VOLC_SECRET_ACCESS_KEY` are no longer read.
  - DeepSeek: the `get_balance` tool and the `user-balance` native operation.
  - MCP tools `speech_raw_request` (Doubao Speech) and `list_models` (Bailian, a duplicate of `list_declared_models`). `native('raw-request')` stays in the SDK.

  `list_voices` on MiniMax and Bailian, and `get_voice` on Bailian, now query the platform, so cloned and designed voices are returned. They previously returned only voices from the bundled model declarations.

  MiniMax `regenerate_video`, `list_video_tasks` and `upload_file`, and DeepSeek `upload_file`, no longer need an extra tool group. The combined server includes platform-specific tools by default; use `MODELBAY_MCP_PLATFORM_TOOLS` to narrow them.

- 49b249e: Add pay-as-you-go `happywan`, `happywan-prime` and `decision-model` on the `bailian` channel, and MiniMax speech recognition with `asr-1.0`. The decision model requires a workspace host, and a missing workspace ID is reported before the request.

  When both pay-as-you-go and Token Plan keys are configured, `make_decision` and an unprefixed `happywan` now prefer the `bailian` channel, like other shared models. Use a `bailian-plan:` or `qwen-plan:` prefix to stay on a subscription.

- 2a9e17e: Add third-party image and video models resold by Bailian: Kling 4.0 and 3.0 Turbo, PixVerse V7 and C1, Vidu Q3, Q4 Preview and image models, and `MiniMax/MiniMax-H3`. Activate each vendor in the Bailian console first. A task that fails because the vendor is not activated now returns an `auth` error with that instruction.

  Model-specific options listed in the Bailian `generate_image` and `generate_video` schemas, such as `enable_sequential`, now take effect when passed directly. They were silently ignored unless placed in `parameters`.

  Add OpenAI embeddings with `text-embedding-3-small` and `text-embedding-3-large`, including an `embed` tool in the MCP server.

- 7f74ee7: Running `modelbay-mcp` without a platform now serves every platform that has a key. It lists one tool per task, finds models on demand with `find_models` and `describe_model`, and rejects parameters the selected model does not support. `modelbay-mcp <platform>` keeps its existing tools. Previously the command without arguments printed the platform list, which is now under `--help`.

  Bailian `generate_image` accepts `aspect_ratio`, and Ark `generate_image` accepts `n` for models that return image sets. The SDK exports `modelVendor()`.

- 5110c9a: The combined MCP server has one `list_voices` tool for cloned and designed voices on MiniMax, Bailian and Doubao Speech, replacing four platform-specific tools. DeepSeek speech and transcription are now part of `generate_speech` and `transcribe_audio` as `deepseek:speech` and `deepseek:transcribe`. DeepSeek file management and FIM remain available with `modelbay-mcp deepseek` only.

  DeepSeek MCP tools that take a `file` accept a local path or URL, and `filename` is optional in that case.

### Patch Changes

- fe4663c: Fix MCP parameters that were changed or dropped without an error:

  - Ark `generate_image` accepts `aspect_ratio`. Without it, the model now picks the ratio from the prompt. Previously a resolution tier such as `2K` always produced a square image.
  - A model-specific option that the selected model does not support, such as `dynamic_range` on Kling, is now rejected before the request, with the models that support it. Unset, `false` and default values are still accepted.
  - Doubao Speech `generate_audio` accepts `kind`, with `music` (default) and `sfx`. Sound effect requests were previously sent as music only.

- Updated dependencies [b4da8d7]
- Updated dependencies [fe4663c]
- Updated dependencies [49b249e]
- Updated dependencies [2a9e17e]
- Updated dependencies [7f74ee7]
- Updated dependencies [5110c9a]
  - modelbay@0.10.0

## 0.9.2

### Patch Changes

- Updated dependencies [547f383]
  - modelbay@0.9.2

## 0.9.1

### Patch Changes

- Updated dependencies [e537840]
  - modelbay@0.9.1

## 0.9.0

### Patch Changes

- 164ca9f: Load the default executor on demand and allow per-operation overrides through `createModelbay`, `createAdapterContext` and MCP `startServer`. Export `createCliDeps` for custom CLI hosts. Model listing and tool discovery work without loading AI SDK modules.

  Use the Vercel AI SDK for MiniMax chat, OpenAI and Seedream image generation, standard Bailian text embeddings, and supported Seedance and Wan video submissions. Keep subscription routing and task recovery on the original channel. Handle SDK warnings per call and reject truncated streams that contain a literal `[DONE]` in their text.

- 6ec5444: Add `MODELBAY_MCP_SKILLS` to choose which Skills a connection publishes, or `none` to publish no Skills. Connecting several platforms no longer has to list the same Skill once per platform. Tools are unaffected.
- b5b8d71: Reuse `pollJob` for SDK and MCP task queries. Release abort listeners after each wait, skip submissions when the signal is already aborted, and stop scheduling queries once the wait budget expires. An SDK timeout keeps the pending job in the configured store. MCP status checks with zero wait still perform one query.
- Updated dependencies [1c7313b]
- Updated dependencies [164ca9f]
- Updated dependencies [b5b8d71]
- Updated dependencies [1052a95]
  - modelbay@0.9.0

## 0.8.5

### Patch Changes

- 50bbd92: MCP 服务默认精简工具清单，保留调用参数和约束。通过 `get_tool_help` 按需查询完整说明和输入 schema，`list_declared_models` 支持按关键词和渠道筛选。可用 `MODELBAY_MCP_TOOLS` 限定当前连接的工具，或用 `MODELBAY_MCP_TOOL_DETAIL=full` 展开完整说明。修正了无关模型参数混入帮助、任务查询等工具的问题。
- Updated dependencies [1c9fabd]
- Updated dependencies [0e7621b]
- Updated dependencies [26426d2]
- Updated dependencies [b12c56d]
  - modelbay@0.8.5

## 0.8.4

### Patch Changes

- 631d93a: 更新方舟 DeepSeek V4.1 Flash 1214 标准版和经济版的按量 ID，分别使用 `deepseek-v4-1-flash-261214` 和 `deepseek-v4-1-flash-economy-261214`。兼容 0.8.3 的旧按量 ID，套餐 ID 和默认模型保持不变。
- d8aeff8: 方舟按量渠道接入 Doubao Seed Audio 1.5，支持文生音频、多模态参考生成、音频分轨和视频翻配。SDK 提供模型绑定的 `native` 操作，MCP 使用 `generate_audio`，CLI 使用 `generate --native audio-generation`。保留音轨说明、视频和原译文字幕，原有豆包语音默认模型不变。
- a43c6f7: 扩展百炼 `bailian-plan` 并新增千问 `qwen-plan`，各用独立密钥和域名。支持套餐对话、图片、视频、语音合成、语音识别、结构化决策和 Node 实时语音会话。模型目录标明团队版限制，MCP 原生工具按渠道路由，CLI 支持 `--input` 和 `--native decision`。固定快照 `deepseek-v4-pro-0813` 在各渠道保留完整 ID。
- Updated dependencies [631d93a]
- Updated dependencies [d8aeff8]
- Updated dependencies [a43c6f7]
  - modelbay@0.8.4

## 0.8.3

### Patch Changes

- dff33a9: 方舟按量渠道新增 Doubao Seed 2.2 Turbo、Coze 2.2 Turbo、DeepSeek V4.1 Flash 1214 标准版和经济版，支持联网搜索与续接响应。按渠道校正 DeepSeek V4.1 Flash 的上下文和输出上限。默认模型不变。MCP 的 `deepseek-v4.1-flash-1214` 仍走套餐，按量调用请用 `ark:deepseek-v4-1-flash-1214-261214`。
- 746defd: MiniMax Chat Completions 支持通过 SDK 的 `input.tools` 声明函数、接收并行调用并回传工具结果。可选的思考字段只在同模型续传。MCP 的 `chat` 继续返回最终回答，收到自定义工具参数时会提示使用 SDK。
- 62e70ea: 修正 Seedance 2.5 和 Flash 编辑任务对辅助视频的时长校验。待编辑的视频至少 4 秒，辅助视频可以短至 2 秒。SDK 在上传前检查已知时长的素材，MCP 的模型说明同步列出编辑和总时长限制。
- Updated dependencies [dff33a9]
- Updated dependencies [746defd]
- Updated dependencies [62e70ea]
  - modelbay@0.8.3

## 0.8.2

### Patch Changes

- 1e550a8: MiniMax 新增按量版 `MiniMax-M4-Highspeed` 和 `DeepSeek-Flash`，MCP 提供 `chat` 工具。对话请求按模型校验思考模式、图片和输出上限，固定的采样参数不再发送。

  百炼按量和 Token Plan 支持分别指定 DeepSeek V4.1 Flash 的 `1017` 和 `1214` 快照。DeepSeek 官方渠道的 `deepseek-flash` 更新为 1214 版。方舟 Agent Plan 新增 `minimax-m4` 和 `deepseek-v4.1-flash-1214`，更新看图能力与 Kimi K2.8 Preview 的输出上限，已下线的 `ark-plan:kimi-k3` 请迁移到 `ark-plan:kimi-k3.1-pro`。默认模型不变。

- Updated dependencies [1e550a8]
- Updated dependencies [a57f6c8]
- Updated dependencies [ef1a4b7]
  - modelbay@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies [f230360]
  - modelbay@0.8.1

## 0.8.0

### Patch Changes

- Updated dependencies [abb732d]
- Updated dependencies [0fd3677]
- Updated dependencies [57877b3]
  - modelbay@0.8.0

## 0.7.0

### Minor Changes

- 5884c93: Serve Modelbay workflows through Skills over MCP (SEP-2640). Each platform publishes the skills and tool references available for its enabled tool groups. MCP clients can discover skills and read their files over stdio.

  Publish static model declarations on built-in platform descriptors. Use one MCP connection catalog for tool discovery, help, Skill references and calls.

  Calls to tools in disabled groups now return an error. Enable the relevant group with `MODELBAY_MCP_GROUPS` to use its tools.

### Patch Changes

- Updated dependencies [5884c93]
  - modelbay@0.7.0

## 0.6.1

### Patch Changes

- e5d5173: 方舟 `doubao-seedream-5-0-260128` 已过官方第十批下线说明的 EOS（2026-11-24 14:00），生命周期改为 `retired`。
- 8b0ed4f: 豆包语音新增 `doubao-seed-tts-3.0`（语音合成 3.0）：走独立的 `voice.cn-beijing.volces.com` 接口，只支持 API Key，文本最长 10000 字，附 10 个 3.0 通用音色。
- Updated dependencies [e5d5173]
- Updated dependencies [8b0ed4f]
  - modelbay@0.6.1

## 0.6.0

### Minor Changes

- 08efce3: 方舟新增图片模型 `doubao-seedream-4-0-260415`（别名 `doubao-seedream-4-0-20260415`，支持组图，最多 14 张参考图，分辨率档位 1K / 2K / 4K）和 Agent Plan 套餐模型 `glm-5.4`；`doubao-seedream-5-0-260128` 的下线日期与官方第十批下线说明对照后不变，仍是 2026-11-24。
- 436d662: 百炼新增 8 个对话模型：`deepseek-v4-pro`、`deepseek-v4.1-flash`、`kimi-k3`、`kimi-k3.1-pro`、`glm-5.3`、`MiniMax-M3.1-Flash`、`mimo-v2.6-pro-ultraspeed`、`stepfun/step-5-preview`；新增 MiniMax 语音合成 `speech-2.8-hd`、`speech-2.8-turbo`、`speech-02-hd`、`speech-02-turbo`（必须指定 voice，单次最多 9999 字符，不支持 instructions，返回音频本身而不是链接）。
- 52bbbae: 模型声明新增 `maxInputTokens`（官方把最大输入与上下文窗口分开公布时才填，渠道上可以单独覆盖），模型信息与 `list_declared_models` 都会带上；渠道新增 `protocol` 字段，用来区分同一接口路径下的不同请求体形态。方舟 14 个模型、OpenAI GPT-6 / 6.1 / 6.2 系列补上最大输入，方舟 `kimi-k3` 标为即将下线。DeepSeek 思考强度支持官方列出的七种请求值，思考开启时不再发送官方不采纳的 `temperature`（显式关闭思考后照常透传）。

### Patch Changes

- 53634df: 更新未显式指定模型时使用的默认值。OpenAI 对话和图像分别改用 GPT-6.2 Astra 和 GPT-Image-2.6 Sunburst，方舟按量与套餐的图像生成和处理改用 Seedream 5.5，百炼按量对话改用 Qwen4-Max，套餐对话继续使用 Qwen3.8-Max，MiniMax 对话和图像分别改用 M3.1 Flash 和 H3 Image。显式传入的模型 ID 仍按原声明解析。
- Updated dependencies [318d726]
- Updated dependencies [08efce3]
- Updated dependencies [436d662]
- Updated dependencies [3100ebf]
- Updated dependencies [53634df]
- Updated dependencies [52bbbae]
- Updated dependencies [ef02c1a]
- Updated dependencies [53634df]
- Updated dependencies [e38a0c9]
  - modelbay@0.6.0

## 0.5.1

### Patch Changes

- 83f3a09: 接入 DeepSeek 官方模型及对话、搜索、网页读取、文件解析、OCR 和语音服务，并加入 SDK、MCP、CLI 平台注册及上游文档对账。
- 28b34d6: 接入火山方舟 Seedream 5.5，支持原生 RGBA 图片生成、最多 99 个图层拆分及富文本 OCR 元数据，修正默认 PNG 输出识别，并同步 SDK、MCP 和 CLI 模型目录。
- Updated dependencies [83f3a09]
- Updated dependencies [28b34d6]
  - modelbay@0.5.1

## 0.5.0

### Minor Changes

- 4fa3d4b: 百炼接入 Qwen-Audio 3.1 语音模型并支持多模态重排序：

  - `qwen-audio-3.1-asr-flash`：同步识别走 DashScope 原生接口，返回带时间戳的句子；`speech_to_text` 可直接选用。
  - `qwen-audio-3.1-asr-flash-filetrans`：录音文件转写（最长 12 小时），新增 native 操作 `asr-filetrans` 与 MCP 工具 `transcribe_file`，`get_job` 返回全文和以秒为单位的句子。
  - `qwen-audio-3.1-tts-next`：音频生成，新增 native 操作 `audio-generation` 与 MCP 工具 `generate_audio`，提示词里可用 `@voice1`–`@voice3` 引用最多 3 段参考音频。
  - `rerank` 的 query / documents 支持 `{text|image|video}` 对象，配合 `qwen3-vl-rerank` 做图文视频重排；新增 `instruct`，`qwen3-vl-rerank` 另有 `fps`。
  - MCP 原生操作工具（`rerank`、`embed`、`edit_video`、`speech_to_text`、MiniMax `h3_image_context_ir` 等）的模型清单只列能用的模型；通用能力工具不变。

### Patch Changes

- Updated dependencies [ef5e661]
- Updated dependencies [4fa3d4b]
- Updated dependencies [ef5e661]
  - modelbay@0.5.0

## 0.4.0

### Minor Changes

- 93440cd: 百炼新增 Token Plan 渠道（`bailian-plan`，密钥 `BAILIAN_TOKEN_PLAN_API_KEY`，只接文本对话），接入仅限套餐的 `qwen4-max-preview`（别名 `qwen4.0-max-preview`，2026-11-25 预览结束下线），并给 qwen3.8-max / qwen3.8-flash / qwen3.7-plus 补上套餐渠道。套餐模型标为 agentOnly。

  百炼对话有工具调用时，思考内容通过 `continuation.reasoningContent` 返回，下一轮同模型自动按 `reasoning_content` 回传。

### Patch Changes

- Updated dependencies [93440cd]
- Updated dependencies [8d90620]
- Updated dependencies [6cf4aa3]
- Updated dependencies [fb7322b]
  - modelbay@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1715702]
  - modelbay@0.3.0

## 0.2.2

### Patch Changes

- Updated dependencies [2975cfe]
  - modelbay@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies [8228dd7]
  - modelbay@0.2.1

## 0.2.0

### Minor Changes

- 84b5bee: 历史模型一律归档，不再支持：`retired` 的模型 SDK 与 MCP 都拒绝调用，MCP 工具 schema 不再列出，能力下全部归档时工具不再提供。MiniMax 的 `MiniMax-M2.7`、`music-3.0`、`music-2.6` 按官方模型列表的「历史模型」小节归档，MiniMax MCP 不再提供 `music_generation`。

### Patch Changes

- 89e1df7: 方舟补回 Responses API 的联网搜索（`web_search`）、续接响应（`previous_response_id`）与 `max_tool_calls`，以及多模态向量化 `embed`（MCP 工具 `embed`）。只对声明里支持的按量模型开放，套餐渠道直接拒绝。
- 9a9587c: npm 包补充关键词在前的描述与 keywords，README 里指向仓库根目录与文档的相对链接改为绝对地址，npm 页面上不再失效。
- Updated dependencies [84b5bee]
- Updated dependencies [89e1df7]
- Updated dependencies [9a9587c]
  - modelbay@0.2.0

## 0.1.3

### Patch Changes

- 816fe0e: 方舟 MCP 支持套餐渠道：`ark-plan:` 前缀的模型走 Agent Plan（`ARK_AGENT_PLAN_API_KEY`），只配套餐 key 时默认走套餐；原来所有调用都按量计费，`ark-plan:` 模型也会用 `ARK_API_KEY` 发出。`PlatformDescriptor` 新增可选的 `channelSecrets`。
- de41805: 百炼：`happyhorse-1.0-video-edit` 改走新的原生操作 `edit-video`（MCP 工具 `edit_video`），`generate_video` 不再接受这个模型；口型同步返回 `task_id`，可以接着查询。
- de41805: 豆包语音：播客返回音频文件输出（优先用平台给的音频 URL，否则拼接流式音频）；TTS 与 Seed Audio 的采样率写进模型声明（`limits.sampleRates`），校验和 MCP schema 都从声明派生；播客按官方文档单独校验。core 新增 `sampleRates` 上限与 `sampleRate` 参数种类。
- b15bd05: 新增环境变量 `MODELBAY_MCP_OUT_DIR`：调用没给 `out_dir` 时，文件结果落到 `<目录>/<平台>`，显式 `out_dir` 仍然优先。原生操作直接带回文件的（如豆包播客）也按同样规则落盘；原生异步任务返回的 `task_id` 登记进 `list_jobs`。
- 039c35a: MiniMax：`design_voice` 的 `voice_id` 改为可选（不传时平台自动生成）；2K 重渲染两种模式都发送 `resolution`；`file_id` 按官方 int64 整数发送，超过 2^53 的值不丢精度；`context-ir` 与 2K 重渲染返回 `job_id` / `task_id`（原来是驼峰的 `taskId`）。
- Updated dependencies [816fe0e]
- Updated dependencies [de41805]
- Updated dependencies [b6dff9c]
- Updated dependencies [de41805]
- Updated dependencies [039c35a]
  - modelbay@0.1.3

## 0.1.2

### Patch Changes

- 9e7b2f8: Add the `openai` MCP platform: `modelbay-mcp openai` serves `chat` (Responses API) and `generate_image` (generation, or editing when `images` are given) for the official OpenAI channel, plus the local `get_tool_help` and `list_capabilities` tools.
- MCP tools no longer advertise an `outputSchema` that requires an `ok` field their results never contained, so clients that validate structured results against `outputSchema` stop rejecting successful calls.
- Updated dependencies [9e7b2f8]
  - modelbay@0.1.2

## 0.1.1

### Patch Changes

- Publish through npm trusted publishing (OIDC), so every package now carries npm provenance.
- Report the real package version in MCP `serverInfo` (0.1.0 always reported `0.1.0`).
- Updated dependencies
  - modelbay@0.1.1
