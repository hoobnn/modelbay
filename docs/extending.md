# 扩展指南

从 0.8.x 的插件或画布接口升级时，先看[迁移指南](migration.md)。

新增模型、平台、能力或 MCP 工具时照这里的清单做。每一项做完都跑 `pnpm verify`。

## 优先复用 Vercel AI SDK

先查 [AI SDK Core](https://ai-sdk.dev/docs/ai-sdk-core/overview) 和[官方 provider](https://ai-sdk.dev/providers/ai-sdk-providers)，再核对仓库锁定版本的类型、请求和返回值。能直接调用的能力交给 SDK。需要扩展时，在平台包里说明具体缺口，并用请求夹具验证。升级 SDK 时用相同的夹具检查能否删掉扩展。

| 场景           | 复用的实现                                                                                                                                                                       | Modelbay 负责的部分                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 标准对话       | [`generateText`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-text)、[`streamText`](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)、工具和 `Output.object` | 声明校验、平台字段、续传内容和流结束标志。工具交给宿主执行                                                                    |
| 套餐渠道       | [兼容 provider](https://ai-sdk.dev/providers/openai-compatible-providers) 可设置地址、密钥和 `fetch`                                                                             | 用渠道选择模型 ID、密钥、端点及允许的参数。套餐密钥缺失时在提交前报错                                                         |
| OpenAI 图片    | [`generateImage`](https://ai-sdk.dev/docs/reference/ai-sdk-core/generate-image) 和 [OpenAI provider](https://ai-sdk.dev/providers/ai-sdk-providers/openai)                       | 单次批量、SVG 额外用量。[JSON 编辑和编辑状态续传](https://developers.openai.com/api/docs/guides/image-generation)保留原生请求 |
| 百炼文本向量   | [兼容向量模型](https://ai-sdk.dev/docs/ai-sdk-core/embeddings)的 `doEmbed()`                                                                                                     | 保留响应索引和请求 ID。多模态或带 `text_type` 等专属参数的请求走百炼原生接口                                                  |
| 方舟图片       | [ByteDance](https://ai-sdk.dev/providers/ai-sdk-providers/bytedance) 的 `image().doGenerate()`                                                                                   | 国内分辨率、组图约束、混排的下载地址和逐项错误。组图一次提交                                                                  |
| 方舟与百炼视频 | ByteDance 和 [Alibaba](https://ai-sdk.dev/providers/ai-sdk-providers/alibaba) 的 `video().doStart()`                                                                             | 校验和上传素材，保留 `asset://` 和 `oss://`。按原渠道和远端 ID 续查、取消。百炼目录外协议或未支持的厂商参数走原生接口         |
| 厂商专属事件   | `parseJsonEventStream`                                                                                                                                                           | DeepSeek Responses 的终包、搜索历史和工具续传，MiniMax H3 的图片顺序和逐项失败                                                |

## 替换执行器

平台实现 `PlatformAdapter`，调用 [ModelExecutor](../packages/core/src/execution.ts) 的一项能力。平台选定渠道、校验声明和处理素材，执行器负责一次调用。平台自己的语音、图像编辑等原生操作继续走原生接口。

- 接入新平台时，先在平台包内解析渠道、密钥和模型。通过 `@modelbay/shared` 的 `chatCompletion`、`executeImage`、`startVideoTask`、`executeEmbedding` 或 `jsonEvents` 发起调用。平台将 URL 和鉴权绑定在 `post` 内，上游网络请求经 `ctx.fetch`。
- 接入另一种实现时，给 `createModelbay({ executor })`、`createAdapterContext({ executor })` 或 `startServer(key, { executor })` 传入 `Partial<ModelExecutor>`。命令行宿主可将客户端传给 `createCliDeps`。覆盖项只作用于当前实例，未覆盖项继续使用默认实现。
- 对话处理 `input`、`structured` 和 `image`，序列化前应用 `transformRequestBody`，流式回复调用 `onText` 和 `onStreamChunk`。工具交回宿主。事件解码只产出 JSON 对象，坏帧产出 `null`，是否中断由平台协议决定。
- 发送一次序列化后的 JSON 给 `request.post`。它只能在调用期间使用一次。视频遇到无法表达的请求时，可在发送前选择平台提供的 `submitNative`，两条路径共用这一次发送机会。返回远端 ID 后，轮询和取消仍在原平台完成。
- 仅 [默认实现目录](../packages/shared/src/vercel/) 可以导入 `ai` 或 `@ai-sdk/*`。在这里转换 `providerOptions` 和 SDK 事件，高层生成接口使用 `maxRetries: 0`。新增实现时保持模块按需导入，避免通过公共入口重新导出第三方类型。

更换整个默认实现，只需替换 [执行器分发入口](../packages/shared/src/execution.ts) 引入的实现并调整依赖。用 `pnpm build && pnpm check:execution` 验证第三方 SDK 不参与目录查询、CLI 和 MCP 自定义调用。请求夹具还要核对实际 URL、鉴权、请求体和请求次数。

## 新增或修改一个模型

1. 在 `packages/<平台>/src/models/` 下新建 `<模型>.ts`，写成 `export default { ... } satisfies ModelDeclaration`。只写数据，不写函数、条件分支或计算出来的值。格式见 [0003](decisions/0003-capabilities-and-model-declarations.md)。
2. 在同目录的 `index.ts` 里导入它，并放进 `all` 数组。数组顺序就是模型清单和 MCP 说明里的展示顺序。同一型号在多个渠道复用时，把不同 ID 写进同一声明的 `channels`，适配器共享这份声明对象。SDK 按对象去重并保留首见顺序。需要上游收到完整快照 ID 的版本要单独声明，别名会解析回目标模型的渠道 ID。
3. 填 `source`、`lifecycle.source`，以及各渠道的 `source`（有的话）：都要是官方文档的 https 链接，再加实际读原文的日期 `YYYY-MM-DD`。域名要在 `scripts/upstream/sources.ts` 的 `OFFICIAL_HOST_SUFFIXES` 白名单里，新平台的文档站要先加进去。
   对话模型还要填 `contextWindow` / `maxOutputTokens` / `maxInputTokens`（官方公布了才填），在字段上方的注释里写官方页面链接、原文用词和核对日期，换算规则见 0003。
   语音合成模型要填渠道的 `endpoint`（请求路径）；同一条路径下平台有多种请求体形态时，再填 `protocol` 指明用哪一种（如百炼的 `minimax` 协议用 `input.voice_setting` 并返回 hex 音频），core 只当字符串承载，取值由平台包自己解释。
4. 不用写测试：`packages/modelbay/test/declarations.test.ts` 会自动检查所有声明，包括有没有登记进 `all`、是否纯数据、来源和日期、生命周期、默认冲突、别名冲突、`optionsSchema`。只有改了请求构造或路由时，才在平台包的 `test/` 里补夹具测试。

5. 要当默认模型的，标 `default: true`，只能标在 `active` 模型上：
   - 所有渠道都用它当默认，就写在声明上；
   - 只在部分渠道当默认（例如新型号只上了按量渠道），就写在对应的渠道条目上：`{ channel: 'bailian', id: 'qwen4-max', default: true }`。渠道级默认优先于声明级默认，规则见 [0006](decisions/0006-channel-level-default-models.md)。换默认后不要留下没有默认的渠道。

模型下线、改名或换默认，都只改声明，不改代码。只有一个渠道下线时，在该渠道条目上写 `sunsetOn`，到期后删掉这个条目，其他渠道不受影响。给原本只在套餐上可用的型号增加按量渠道时，检查 MCP 在双密钥和缺套餐密钥时的路由。需要保留旧 ID 的计费路径时，在原渠道上声明 `bindUnprefixedId: true`。显式渠道前缀优先。

同一快照只在某个渠道改名时，把旧 ID 放入该渠道的 `legacyIds`。SDK 仍能按原渠道解析旧配置，请求发送当前 ID。旧 ID 不参与上游对账，也不列入 MCP 的可选模型。

## 新增一个平台

消费入口通过平台注册表发现平台。新平台在各自的包里提供声明和能力，再登记对外子路径及上游来源。

1. 照现有平台建 `packages/<平台>/`：`package.json`（`exports` 有 `"."`，有 Node 扩展再加 `"./node"`）、`tsconfig.json`、`tsconfig.build.json`、三行的 `vite.config.ts`（`definePackageConfig(import.meta.url)`）、`README.md`。
2. 写适配器：`adapter.ts` 只解析模型和分发，每种能力一个文件，鉴权、请求和错误映射放 `http.ts`。模型专属参数用 `@modelbay/shared` 的 `validateOptions` 校验，失败一律抛 `ProviderError`。根入口只能用各运行时都有的 API（`fetch`、`Uint8Array`、`crypto.subtle`……）。
3. 写声明：`src/models/*.ts` 加 `src/models/index.ts`，根入口导出 `models`。
4. 写 `src/platform.ts`，用 `definePlatform()` 导出描述对象，并从 `src/index.ts` 再导出：
   - `key`：包名后缀，也是 MCP 命令的参数；
   - `models`：直接引用 `src/models/index.ts` 的 `all`，供目录发现、声明自检和上游对账读取；
   - `secrets`：必填密钥（外层任选一组，内层同组要配齐）、可选配置、别名；
   - `createAdapters(options)`：返回本平台的全部适配器；
   - `mcp.tools`（可选）：有它就自动有 `modelbay-mcp <key>`。写了 `unified` 的工具同时进入统一入口。
5. 有 Node 专属能力（文件 I/O、`sharp`、对象存储 SDK、WebSocket）的，放进 `src/node/`，从 `src/node/index.ts` 导出 `nodeOptions`。这些依赖写成可选 peer 依赖，在实现里惰性导入。
6. 在 `packages/modelbay` 里登记：
   - `src/platforms.ts` 的 `PLATFORMS` 加一行；
   - `src/index.ts` 加命名空间再导出；
   - `src/platform/<平台>.ts`（有 Node 扩展的再加 `<平台>-node.ts`）一行再导出，在 `package.json` 的 `exports` 里登记 `./<平台>`（和 `./<平台>/node`）；
   - `package.json` 的 `devDependencies` 加 `"@modelbay/<平台>": "workspace:*"`，平台包的第三方依赖并到 `modelbay` 的 `dependencies` / 可选 peer；
   - 有 Node 扩展的，在 `src/node.ts` 的 `NODE_LOADERS` 加一行。
   - 平台包本身的 `package.json` 标 `"private": true`，不单独发布。
7. 在 `scripts/upstream/sources.ts` 的 `SOURCES` 里登记模型列表页和下线公告页，并在 `.github/workflows/upstream-docs.yml` 的平台列表里加上 `key`，见 [上游文档对账](upstream.md#新增平台或页面)。
8. `pnpm install`，然后 `pnpm verify`。打包入口、测试别名、TS 路径、覆盖率门槛（80%）都按目录约定自动生效，不用改。

平台包之间不互相依赖，公共的 HTTP、对话、尺寸换算放进 `@modelbay/shared`。目前唯一的例外是方舟依赖豆包语音（套餐渠道复用豆包语音的合成协议）。

## 新增一个归一化能力

只有一家平台有的能力先走 `native`，第二家也支持了再升级成归一化能力（见 0003）。

1. 在 `packages/core/src/capabilities.ts` 的 `ADDITIONAL_CAPABILITIES` 里加名字，并在 core 里定义它的输入输出类型。
2. 需要按模型校验的上限，加进 `ModelLimits` / `MediaRequirements`，并在 `deriveModelParam()` 里翻译成 JSON Schema。
3. 各平台适配器在 `submit` 里实现它，声明的 `capabilities` 里加上它。
4. 如果 MCP 里已有通用工具名对应这个能力，在 `packages/mcp/src/tool-meta.ts` 的 `TOOL_CAPABILITY` 里加映射；否则在平台的工具定义里写 `capability`。

## 新增一个 native 操作

1. 操作名加进 `packages/core/src/capabilities.ts` 的 `NATIVE_OPERATIONS`，名字用短横线小写。
2. 适配器实现 `native(op, params, ctx)`，并把 op 列进 `nativeOperations`。只有 Node 能跑的，实现放进 `src/node/`、通过 `nodeOptions` 注入，并把 op 列进适配器的 `nodeOnly`。
3. 需要 MCP 工具时，见下一节。

## 新增一个 MCP 工具

1. 在 `packages/<平台>/src/mcp/tools.ts` 里加一条 `ToolSpec`：`name`、`description`、`inputSchema`。只写平台特有的字段，不写模型 ID、上下限、默认值或生命周期，这些由声明派生。
2. 告诉生成器怎么路由：
   - 归一化能力：写 `capability`，随模型变化的参数写进 `modelParams`；
   - 平台独有操作：写 `native: '<op>'`；
   - 只读查询写 `nature: 'query'`，破坏性操作写 `nature: 'mutate'`；
   - 默认不该暴露的（管理、实时、需要本地文件）写 `group`。
3. 跨平台通用的工具名（`chat`、`generate_image`、`get_job`……）不用写这些字段，`packages/mcp/src/tool-meta.ts` 会按名字推断。新的通用约定才改那个文件。
4. `inputSchema` 里的每个参数都要真的生效。通用换算（见 [MCP 工具生成](mcp.md)）覆盖不到的，写 `mapArguments` 换成适配器读的字段或 native 参数；做不到就不要写进目录。在 `packages/mcp/test/real-<平台>.test.ts` 里用真实适配器加注入 fetch 断言请求体。
5. 属于通用任务（生图、配音、转写等）的，写 `unified` 接入统一入口，字段名不同的在 `params` 里映射。规则见 [统一入口](mcp.md#统一入口)。

完整规则见 [MCP 工具生成](mcp.md)。

## 新增一个 MCP Skill

需要跨工具说明任务步骤时，在 `packages/mcp/skills/<技能名>/SKILL.md` 添加工作流。使用标准 Agent Skills `name` 和 `description`，在 `metadata.modelbay-entry-tools` 写触发发布的工具，在 `metadata.modelbay-related-tools` 写辅助工具。这些值由空格分隔。服务启动时按当前连接的工具清单筛选，并生成 `references/tools.md`。模型 ID、上下限和默认值继续来自模型声明。详见 [Skills over MCP](mcp.md#skills-over-mcp)。
