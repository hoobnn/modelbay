# Modelbay

**简体中文** · [English](README.md)

[![npm](https://img.shields.io/npm/v/modelbay)](https://www.npmjs.com/package/modelbay)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Modelbay 是开源（MIT）的 TypeScript SDK、MCP 服务和命令行工具，统一接入火山方舟（豆包、Seedream、Seedance）、阿里云百炼 / DashScope（千问、万相）、MiniMax、豆包语音、OpenAI 和 DeepSeek，覆盖对话、图像、视频、语音和音乐。SDK 负责轮询异步任务。

用 `npm i modelbay zod` 安装 SDK，或用 `npx -y @modelbay/mcp` 给 Claude Code、Codex、Cursor、Claude Desktop 接入 MCP 服务。npm 上有三个包：[`modelbay`](https://www.npmjs.com/package/modelbay)、`@modelbay/mcp`、`@modelbay/cli`。

标准对话、工具调用、结构化输出及已支持的图像和视频请求默认按需加载 [Vercel AI SDK](https://ai-sdk.dev/docs)。Modelbay 补充方舟 Agent Plan、百炼和千问 Token Plan 的渠道选择、模型与素材校验，支持按原渠道和任务 ID 续查。

宿主可以用 [ModelExecutor](docs/extending.md#替换执行器) 按实例替换对话、生图、视频提交、文本向量和事件解码。读取模型目录或启动 MCP 服务时无需加载 AI SDK。

SDK、MCP、CLI 共用一份 TypeScript 实现。模型参数、上下限、默认值和生命周期都写成声明数据，MCP 工具 schema 从声明派生，上游改动只需改一处。
平台注册表提供静态模型目录，供上游文档对账和 MCP 枚举使用。实际调用由三个入口共用的平台适配器执行。

## 快速开始

```ts
import { createModelbay } from 'modelbay'

const mb = createModelbay({ secrets: { ARK_API_KEY: process.env.ARK_API_KEY ?? '' } })
const { outputs } = await mb.generate({
  capability: 'image.generate',
  model: 'ark:doubao-seedream-5-5-261028',
  input: { prompt: 'a cat wearing a hat' },
})
// outputs[0] 是 URL 或字节，下载和保存由调用方负责
```

模型引用写成 `渠道:模型 ID`。上例走方舟按量渠道，套餐用户改用 `ark-plan:doubao-seedream-5.5` 和 `ARK_AGENT_PLAN_API_KEY`。省略 `model` 时，SDK 和 CLI 只从 `active` 声明中选默认模型，不会按当前配好的密钥切换渠道。视频生成用 `video.generate` 和 `input.prompt`，配音用 `audio.speech` 和 `input.text`，并提供对应渠道的密钥。

在编程或智能体工具中交互使用 [Token Plan](packages/bailian/README.md#token-plan) 时，阿里云百炼用 `bailian-plan:` 和 `BAILIAN_TOKEN_PLAN_API_KEY`，千问 AI 平台用 `qwen-plan:` 和 `QWEN_TOKEN_PLAN_API_KEY`。两者都通过 `modelbay-mcp bailian` 提供服务，按量渠道仍用 `bailian:`。

DeepSeek 的搜索、网页读取、文件、文字识别和语音接口通过 [`modelbay/deepseek`](packages/deepseek/README.md) 和 `modelbay-mcp deepseek` 提供。

## 命令行

直接运行 `npx -y @modelbay/cli models ark` 可以查看方舟按量模型。安装 `npm i -D @modelbay/cli zod` 后，在项目中运行以下命令。

```sh
npx modelbay models ark
npx modelbay capabilities
npx modelbay doctor
npx modelbay generate --capability image.generate --prompt "a cat" --model ark:doubao-seedream-5-5-261028
```

前三条只读取本地目录和配置。`doctor` 检查密钥是否配置，不发起鉴权请求。`generate` 会调用上游服务。

## Skills over MCP

每个 Modelbay MCP 连接按当前平台和工具组发布技能。支持 [SEP-2640](https://skills.extensions.modelcontextprotocol.io/) 的客户端连接后，可以按需读取选模型、生成视频和恢复任务等工作流，以及当前连接的工具清单。详见 [MCP 接入说明](packages/mcp/README.md#skills-over-mcp)。

## 常见问题

**Modelbay 是什么？** 面向火山方舟、阿里云百炼、MiniMax、豆包语音、OpenAI 和 DeepSeek 的 TypeScript SDK、MCP 服务和 CLI。三个入口共用一套适配器和模型声明。

**怎么在 Claude Code、Codex、Cursor、Claude Desktop 里用？** 添加一个运行 `npx -y @modelbay/mcp` 的 MCP 服务，并通过它的环境变量传入各平台密钥，例如 `ARK_API_KEY` 和 `OPENAI_API_KEY`。它提供所有配了密钥的平台，每种任务一个工具，模型按需查找。只想用一个平台的全部专属工具时，在命令后加平台名：`ark`、`minimax`、`bailian`、`doubao-speech`、`openai` 或 `deepseek`。详见 [`packages/mcp/README.md`](packages/mcp/README.md)（英文）。

**支持哪些平台和能力？** 方舟、百炼、MiniMax、豆包语音、OpenAI 和 DeepSeek 按平台提供对话、生图与改图、生视频、语音合成、音乐、音色复刻与设计、语音识别。可用 `modelbay models`、`modelbay capabilities` 查看当前清单。详见[目标与范围](docs/goals.md)。

**收费吗？什么许可证？** 免费开源，MIT 许可证。模型调用费用由各平台按你自己的账号计费。

**API 密钥放哪里？** 由宿主通过 `createModelbay({ secrets })` 或环境变量传入，如 `ARK_API_KEY`、`BAILIAN_API_KEY`（别名 `DASHSCOPE_API_KEY`）、`MINIMAX_API_KEY`、`DOUBAO_API_KEY`、`OPENAI_API_KEY`、`DEEPSEEK_API_KEY`。SDK 不保存也不打印密钥。

**能在 Node 以外使用吗？** `modelbay` 根入口只用 Node、Bun、Deno 和浏览器都有的 API；Node 专属能力放在 `modelbay/node` 子路径。

**什么时候该用别的？** 只调用一家平台、又需要它的全部专有功能时，直接用该平台的官方 SDK 更省事。Modelbay 适合跨多家平台调用，或把它们暴露成 MCP 工具。

## 更多

- 包说明与完整 API：[`packages/modelbay/README.md`](packages/modelbay/README.md)（英文）
- 目标与范围、扩展指南、工程规范：[`docs/`](docs/goals.md)
- 许可证：MIT © ikuyu
