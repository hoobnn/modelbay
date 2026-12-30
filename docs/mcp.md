# MCP 工具与 Skills

`@modelbay/mcp` 把注册表里带 `mcp` 的平台变成 MCP server，有两种启动方式：

- `modelbay-mcp`：统一入口，一个连接提供所有已配置密钥的平台，工具按任务划分。取舍见 [0007](decisions/0007-unified-mcp-entry.md)。
- `modelbay-mcp <平台>`：只启动一个平台，提供该平台的全部工具。

两种方式共用平台包里的工具定义。工具定义分两层：平台包只写与模型无关的部分，与模型有关的部分在启动时从声明派生。

## 统一入口

工具清单固定，不随模型数量变化：

| 工具                                          | 用途                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------- |
| `find_models`                                 | 按 `task`、厂商、关键词、能力、时长和分辨率查模型。不带参数时返回总览 |
| `describe_model`                              | 一个模型的限制、专属参数和音色                                        |
| `chat`、`generate_image`、`generate_video` 等 | 每种任务一个工具。没有可用模型的任务不列出                            |
| `list_voices`                                 | 查账号里复刻和设计的音色，或按 ID 查一个音色的状态，可跨平台          |
| `get_job`                                     | 查任务、补取文件。不传 `job_id` 时列出本次连接提交的任务              |

任务和通用参数写在 `src/unified-tools.ts`，模型归类在 `src/unified-catalog.ts`，核对与转发在 `src/unified.ts`。调用按这个顺序处理：

1. 找到模型所在的平台和承接任务的平台工具。没给 `model` 时用用户设置的默认模型，没有设置就报错。
2. 核对参数。通用参数按模型的 `limits` 检查，`options` 按该模型的 schema 检查。不认识或不支持的参数报错，请求不提交。
3. 按 `ToolSpec.unified` 改名，交给平台处理器。之后与单平台启动完全相同。
4. 任务 ID 加上渠道前缀返回。`get_job` 据此找回原平台，重新连接后仍然有效。

平台工具用 `unified` 接入：

- `task`：承接哪种任务。一个任务可以有多个工具。声明了 `native` 操作的专用模型走对应工具，如文件转写；其余模型走通用工具。
- `params`：通用参数名到本工具参数名的映射，同名的不用写。两边都没有的参数视为不支持。
- `modelParam`：模型 ID 放进哪个参数。`null` 表示这个操作不选模型，目录里用平台服务名占一个条目。
- `notes`、`required`：通用参数在该平台的特殊含义，以及必须由调用方给出的专属参数。

音色查询用 `voices` 接入 `list_voices`：`idParam` 是按 ID 查询时的参数名，`lists` 是列表结果里放账号音色的字段，`page` 是翻页参数。一个平台查询失败不影响其他平台。

没写 `unified` 或 `voices` 的平台业务工具默认也提供，名字带平台前缀，如 `doubao_speech_generate_podcast`。通用任务已覆盖的，以及离开原始协议就用不上的标 `platformOnly`，只在单平台启动时出现，如 DeepSeek 的原始协议请求和它引用的云端文件。需要打开工具组的，`find_models` 的总览会列出。

| 环境变量                      | 作用                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `MODELBAY_MCP_DEFAULT_MODELS` | 各任务的默认模型，如 `image=ark:<ID>,video=bailian:<ID>`。无效的条目忽略并写日志        |
| `MODELBAY_MCP_PLATFORM_TOOLS` | 只提供列出的平台专属工具，填 `平台.工具` 或 `平台`；`none` 表示都不提供，不设就全部提供 |
| `MODELBAY_MCP_TOOLS`          | 只提供列出的工具，平台专属工具写带前缀的名字；查找和任务查询始终保留                    |

`MODELBAY_MCP_GROUPS`、`MODELBAY_MCP_SKILLS`、`MODELBAY_MCP_OUT_DIR` 与单平台启动含义相同。以下各节除特别说明外都指平台工具，两种启动方式都适用。

模型声明可从 `PlatformDescriptor.models` 读出。适配器尚未初始化时，工具 schema 和 `list_declared_models` 仍能用静态目录回答。

## 两层来源

| 层               | 写在哪                                             | 内容                                                                                   |
| ---------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 平台特有部分     | `packages/<平台>/src/mcp/tools.ts`（`ToolSpec[]`） | 字段形状、平台开关、参数说明；`capability`、`native`、`nature`、`group`、`modelParams` |
| 与模型有关的部分 | 运行时由 `packages/mcp/src/derive.ts` 从声明派生   | `model` 的可选 ID 与默认值、随模型变化的参数范围、说明里的模型清单与生命周期提示       |

工具定义里不出现模型 ID、上下限数值、默认值或生命周期字符串。改一份声明，MCP 的 schema 和说明就跟着变，`packages/mcp/test/declaration-driven.test.ts` 在内存里改声明并断言生成结果随之变化。

`modelParams` 写明哪些参数随模型变化（`duration`、`resolution`、`aspectRatio`、`count`、`seed`、`speed`、`promptLength`、`references`），由 core 的 `deriveModelParam()` 从 `ModelLimits` / `MediaRequirements` 翻译成 JSON Schema 约束。声明 `optionsSchema` 里的上下限和默认值只增不覆盖地并入。这样并入的参数只有部分模型支持，调用时按所选模型核对：没有声明的参数直接报错并列出支持它的模型，不静默丢掉；空值、`false` 和默认值放行。

## 工具清单与上下文

`modelbay-mcp <平台>` 默认精简 `tools/list`。平台工具用 `ToolSpec.summary` 说明用途、关键限制和计费方式，未写摘要时沿用平台说明。调用字段、必填项、默认值、取值约束和四个 hint 都保留。逐模型清单、别名和详细用法按需查询。帮助、任务查询和没有关联模型的原生服务只使用工具自己的参数，避免混入平台首个模型的选项。

- `get_tool_help` 接收 `tool`，返回该工具的完整说明和模型限制。再传 `include_schema: true` 可同时取回完整输入 schema 与可选模型 ID。
- `list_declared_models` 可组合 `capability`、`channel`、`keyword`。关键词忽略大小写，匹配名称、模型 ID 和别名。指定渠道时仅返回该渠道的记录。三个参数都省略时可以查完整目录，包括已归档的模型。
- `MODELBAY_MCP_TOOL_DETAIL=full` 在工具清单中直接展开完整说明。编程接口 `listTools()` 和 `createHandlers()` 默认保留完整说明，后者传 `toolDetail: 'compact'` 可使用精简模式。

连接只需要部分工具时，可在启动前设置 `MODELBAY_MCP_TOOLS`。多个工具名用逗号分隔，先按名称筛选，再应用渠道与工具组限制。`core` 组的 `get_tool_help` 和 `list_declared_models` 始终保留。未设置或留空会保留当前组的所有可用工具。名称筛选同时影响实际调用和 Skill 的工具引用。异步任务要保留用来查询进度和恢复交付的工具。

```sh
MODELBAY_MCP_TOOLS=chat modelbay-mcp bailian
MODELBAY_MCP_TOOLS=generate_video,get_job,recover_job,list_jobs modelbay-mcp ark
```

修改启动环境后重新连接。希望避免把图片、音频等二进制结果直接送回客户端时，指定 `out_dir` 或设置 `MODELBAY_MCP_OUT_DIR`。

## 路由与元数据

每个工具最终落到三种路由之一：

- `submit`：按归一化能力调 `adapter.submit()`，能力取工具定义的 `capability`，没写就按通用工具名约定推断。
- `native`：工具定义写了 `native: '<op>'`，调 `adapter.native(op, params)`。只有一家平台有的能力走这条。
  native 工具的模型清单：有声明在 `native` 字段里写了这个操作的专用模型时只列它们；没有时排除标了其他 native 操作的模型（如百炼 `speech_to_text` 不列文件转写模型）。通用能力工具不按 `native` 筛，因为有的模型既能按能力调用，又带附加操作（如 MiniMax-H3-Image）。
- `local`：MCP 自己回答，不联网（`get_tool_help`、`list_capabilities`、`list_jobs` 等）。`get_job` / `recover_job` 例外，它们调 `adapter.poll()`。处理器实现在 `@modelbay/mcp`，工具名约定在 `src/tool-meta.ts`。

`submit` 之前参数按这个顺序处理：

1. 去掉 `null`（schema 里 `default: null` 表示没填）。
2. 工具定义里的 `mapArguments(args, { model })`：平台专属换算，比如把平铺字段放进适配器白名单里的 `extra`、把布尔开关换成接口要的形状。`native` 路由的参数也由它产出。
3. `src/arguments.ts` 的通用换算：`prompt` / `system` / `history` / `images` 拼成 `messages`（`images` 成为图片片段），`max_tokens` → `maxTokens`，`voice_id` → `voice`，`instructions` → `instruction`，`negative_prompt` → `negativePrompt`，`n` → `count`，`images` → `references`（生图），`ratio` / `aspect_ratio` → `aspectRatio`，`first_frame` / `last_frame` → `firstFrame` / `lastFrame`，`reference_images` / `reference_videos` / `reference_audios` → `references`，识别的 `audio` → 素材引用。只在归一化字段缺失时补，原字段保留。
4. `model`、`wait`、`out_dir` / `output_directory` 由 MCP 层处理，不交给适配器。

工具目录里写了的参数必须真的生效：要么经上面几步进了上游请求，要么从目录里删掉。

平台工具不写 `outputSchema`。MCP 规定声明了 `outputSchema` 就要返回符合它的 `structuredContent`，客户端可以按它校验；而生成、查询、帮助各工具的结果形状不同（`get_tool_help` 只返回文本）。只有 MCP 自带的 `list_declared_models` 声明了，结果确实是 `{ models }`。快照里的 `outputSchema` 是旧版遗留，`tools.test.ts` 不对照它。

### 素材、任务与结果

- 素材：`src/assets.ts` 给适配器上下文注入 `assets`，按 `assetId` 读本地路径（相对 server 的工作目录，支持 `~`）、`file://`、`http(s)://` 和 `data:` URL。方舟的参考视频 / 音频是公网 URL 或 `asset://ID` 时由适配器原样转给上游，不经这里读取。
- 方舟 `generate_audio` 走同步接口，按量和套餐渠道都支持，套餐需 Large 及以上。只有套餐密钥时默认走套餐。音频分轨保留各轨类型与描述，视频翻配区分原文和译文字幕，所有文件均支持 `out_dir`。请求 ID 仅供追踪，不能用于 `get_job`。
- 异步任务：提交返回 `job_id`（就是平台任务 ID，和 `task_id` 同值）。`wait` 秒内（最多 90）接着轮询 `adapter.poll()`；`get_job` / `recover_job` 按 `job_id` 或 `task_id` 查询，别处提交的任务也能查。任务记录只在进程内存里，`list_jobs` 只列本进程提交的任务。
- 结果：给了 `out_dir` / `output_directory` 时，文件结果写到该目录（URL 先下载）；没给时用环境变量 `MODELBAY_MCP_OUT_DIR` 下按平台分的子目录（如 `~/Downloads/modelbay/ark`），两者都没有才不落盘。条目带 `path`。文件名总带时间戳和序号，适配器给的名字只当前缀，多张输出、多次调用不会互相覆盖。已落盘的任务再用 `get_job` 查同一目录时直接返回上次结果，不重复下载。没给时，字节（`Uint8Array`）不进 JSON 文本：图片、音频按 MCP 标准的 base64 `image` / `audio` 块返回，其他文件用内嵌 `resource` 块，文本里只留字节数和块序号；URL 原样给出。

`test/real-adapter.test.ts` 和 `test/real-<平台>.test.ts` 用真实适配器加注入的 fetch 断言 MCP 参数真的进了上游请求体；其余测试用假适配器，测不出字段名对不上。

`src/tool-meta.ts` 只放跨平台通用的工具名约定（同名工具在各平台语义一致）。平台独有的工具在自己的 `tools.ts` 里写 `native` / `nature` / `group`，优先于通用约定（写了 `native` 的同名工具也不再走本地处理器，如豆包语音的 `get_voice`），所以新增平台独有工具不需要改 `@modelbay/mcp`。

## annotations

四个 hint 全部从 `nature` 派生，工具定义里不手写：

| nature   | readOnly | destructive | idempotent | openWorld |
| -------- | -------- | ----------- | ---------- | --------- |
| generate | false    | false       | false      | true      |
| query    | true     | false       | true       | true      |
| mutate   | false    | true        | false      | true      |
| local    | true     | false       | true       | false     |
| realtime | false    | false       | false      | true      |

删除、上传、热词表这类会改动账号数据的操作标 `mutate`。

## 工具组

`MODELBAY_MCP_GROUPS`（逗号分隔）决定当前连接启用的组，默认只有 `core`。工具清单、帮助、能力查询、Skill 引用和实际调用均使用同一个连接目录。调用其他组的工具时会返回所属组及当前启用状态。

| 组           | 默认   | 放什么                                                              |
| ------------ | ------ | ------------------------------------------------------------------- |
| `core`       | 启用   | 生成、上传素材、业务查询（音色、任务、文件）、本地只读工具          |
| `realtime`   | 不启用 | 为实时会话预留，当前没有对应的 MCP 工具                             |
| `management` | 不启用 | 会删除或改写业务数据的工具：删除视频任务、热词表、DeepSeek 文件删除 |
| `node`       | 不启用 | 需要本地文件 I/O 的工具；适配器 `nodeOnly` 里的操作强制归入         |

API Key、服务开停、订单、配额和余额属于账号后台，不提供工具，见[目标与边界](goals.md#不做的事)。

## 统一工具名与额外工具

- 同类工具优先沿用 `chat`、`generate_image`、`generate_video`、`get_job` 等通用名。平台原生接口可能使用不同名称，例如 DeepSeek 的 `synthesize_speech`。当前连接能调用哪些工具以 `tools/list` 为准。
- MiniMax 的 `chat` 支持系统提示、历史消息和本轮图片。工具层将 `max_tokens` 映射到 `maxTokens`，适配器发送 `max_completion_tokens`。思考和采样参数由选中的型号校验，显式顶层参数优先于 `parameters` 中的同名项。
- 每个平台额外有一个 `list_declared_models`：列出声明里的模型、能力、生命周期提示和各渠道的上下文窗口 / 最大输出 / 最大输入（官方公布了才有），客户端不用硬编码模型清单。工具名要符合 `^[a-zA-Z0-9_-]{1,64}$`，所以不用带冒号的名字。
- `resources/list` 列出当前连接的 Skill 文件。`resources/templates/list` 和 `prompts/list` 返回空集合。

## 音色查询

`voice.list` 是归一化能力。MiniMax 和百炼的 `list_voices` 向平台查询账号里的音色，百炼还提供 `get_voice`。模型声明里的预置音色用 `describe_model` 或 `list_declared_models` 查看。豆包语音通过 `get_voice` 按 `speaker_id` 查单个音色。统一入口把它们合成一个 `list_voices`。各平台按已有接口发布工具，调用前可用 `tools/list` 确认。

## Skills over MCP

`@modelbay/mcp` 实现 [MCP Skills Extension（SEP-2640）](https://skills.extensions.modelcontextprotocol.io/specification/beta/skills)。客户端用 `server/discover`（MCP `2026-07-28`）或 `initialize`（早期修订）发现 `io.modelcontextprotocol/skills`，用 `skills/list` / `skills/get` 获取技能元数据和文件摘要，再用 `resources/read` 读取 `SKILL.md` 和所需的参考文件。

工作流放在 `packages/mcp/skills/<技能名>/SKILL.md`，随 npm 包发布。启动时，`src/skills.ts` 根据当前平台和已启用的工具组生成清单、`references/tools.md` 和每个文件的 SHA-256 摘要。清单和文件内容在连接期间来自同一份快照。

- `metadata.modelbay-entry-tools` 指定这份 Skill 的入口工具。任意入口工具出现在 `tools/list` 时就发布该 Skill。
- `metadata.modelbay-related-tools` 指定可按需使用的辅助工具。参考文件只列出当前连接提供的入口和辅助工具，以及 schema 的必填字段。
- `MODELBAY_MCP_SKILLS` 按名称选择当前连接发布的 Skill，多个用逗号分隔，`none` 不发布，未设置或留空发布全部，未知名称忽略。它不影响工具。同时连接多个平台时，同名 Skill 会各出现一份，可让每个 Skill 只由一个连接发布。编程接口给 `createHandlers()` 传 `skills`。
- `SKILL.md` 说明任务步骤和如何选择工具。模型参数、默认值、生命周期和平台选项由工具 schema、`list_declared_models` 和 `get_tool_help` 提供。

以方舟为例，视频技能的入口是 `skill://modelbay/ark/modelbay-video/SKILL.md`。它教 Agent 先核对模型和参考素材，再提交任务、用同一个 ID 查询状态并交付文件。

## 工具清单快照

`packages/mcp/test/baselines/<平台>.json` 是工具清单快照（2026-11-04 冻结，2026-11-06 删去适配器没有实现的工具和参数后为方舟 8、MiniMax 17、百炼 18、豆包语音 16，共 59 个）。`test/tools.test.ts` 打开全部工具组后逐个对照：快照里的工具名都在，`inputSchema` 的关键字段和 `required` 都保留，四个 hint 齐全，防止重构时工具或字段悄悄丢失。新增平台不需要快照。删工具或参数时同步改快照，并在 PR 里说明原因。

这份快照用于检查向后兼容，不能用来统计当前工具数。方舟已提供 `embed`，百炼已提供 `edit_video`，MiniMax 已提供 `chat`。MiniMax 的视频进度通过 `get_job` 查询。豆包语音没有统一的 `poll`，不提供 `get_job`、`recover_job`、`list_jobs`，也未发布实时会话四件套和 `upgrade_voice`。

2026-11-11 放宽的字段：百炼 `rerank.query` 从字符串放宽为字符串或 `{text|image}` 对象（qwen3-vl-rerank 多模态重排），原来的字符串调用不受影响。
