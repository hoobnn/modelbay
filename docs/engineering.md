# 工程规范

这里写的是怎么写代码、怎么测试、怎么发布。新增模型、平台、能力的步骤见 [扩展指南](extending.md)，高成本的取舍记在 [ADR](decisions/README.md)。

## 工具链

| 项                          | 选择                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| Node                        | `>=24`，`.node-version` 写 `26`                                                          |
| 包管理                      | pnpm workspace，`"packageManager": "pnpm@12.30.1"`                                       |
| lint / 格式化 / 测试 / 打包 | Vite+（`vp check`、`vp test`、`vp pack`）；`vpx -s <file>.ts` 直接运行 TS，不用先 build  |
| TypeScript                  | `^7.1.2`（工作区 catalog），`strict`、`noUncheckedIndexedAccess`、`verbatimModuleSyntax` |
| 文档检查                    | `markdownlint-cli`                                                                       |
| 提交检查                    | husky + commitlint；pre-commit 对暂存文件跑 `vp check --fix` 和 `markdownlint --fix`     |
| 版本管理                    | changesets，所有包一个版本号                                                             |

格式化：单引号、不加分号、行宽 100。lint 开启 `typeAware`。配置都在根 `vite.config.ts`。

## 目录

```text
packages/
  core/            @modelbay/core（内部）：能力、声明、校验、任务运行、平台描述类型（运行时无关）
  shared/          @modelbay/shared（内部）：平台共用的执行器分发、HTTP、素材、模型清单、MCP 字段和 Node 扩展
    src/vercel/    Vercel AI SDK 的按需加载入口和各项协议转换
  ark/             @modelbay/ark（内部）：火山方舟（按量 + 套餐两个渠道）
  bailian/         @modelbay/bailian（内部）：阿里云百炼（按量、百炼和千问 Token Plan）
  minimax/         @modelbay/minimax（内部）
  doubao-speech/   @modelbay/doubao-speech（内部）：豆包语音
  openai/          @modelbay/openai（内部）：OpenAI 与 OpenAI 兼容渠道
  deepseek/        @modelbay/deepseek（内部）：DeepSeek 对话与应用 API
  modelbay/        modelbay（发布）：汇总入口、平台注册表、modelbay/node、modelbay/<平台>，构建时打进内部包
  mcp/             @modelbay/mcp（发布）：MCP 工具与技能，命令 modelbay-mcp [平台]
    skills/        各任务的 SKILL.md，随 npm 包发布
  cli/             @modelbay/cli（发布）：命令 modelbay
test/              跨包的离线协议样本，不依赖平台实现
scripts/           仓库级检查：覆盖率、包发布、许可、core 运行时隔离；upstream/ 是上游文档对账
docs/
vite.package.ts    各包共用的打包入口探测与测试别名
```

平台包的内部结构：

```text
src/
  index.ts         根入口，运行时无关
  platform.ts      平台描述对象，引用静态模型目录和工具定义，提供适配器工厂
  models/          模型声明，一个模型一个文件，纯数据；index.ts 汇总成 all
  mcp/tools.ts     MCP 工具定义（没有 MCP 的平台不建）
  node/            Node 专属实现，从 @modelbay/<平台>/node 导出 nodeOptions
  adapter.ts       适配器工厂：解析模型和渠道，再按能力分发
  *.ts             每种能力一个文件（chat、image、video、speech……），另有鉴权、请求和错误映射
test/
  *.test.ts        测试
  fixtures/        录制好的请求和响应
```

适配器里只留分发。一种能力的校验、请求体和响应映射放在同一个文件，能力之间共用的素材处理和任务查询单独成文件，百炼的划分见[它的 README](../packages/bailian/README.md#source-layout)。

### 声明与调用路径

```mermaid
flowchart LR
    Models[各平台模型声明] --> Registry[平台注册表]
    Tools[平台工具定义] --> Registry
    Registry --> Audit[上游文档对账]
    Registry --> Catalog[MCP 连接目录]
    Catalog --> Skills[Skills over MCP]
    Registry --> Adapters[平台适配器]
    Adapters --> Execution[ModelExecutor]
    Execution --> Vercel[默认按需加载的实现]
    Execution --> Custom[宿主替换的实现]
    Adapters --> Native[厂商原生操作]
    Adapters --> SDK[SDK]
    SDK --> CLI[CLI]
    Catalog --> Routing[MCP 调用路由]
    Adapters --> Routing
```

## 包的约定

- 只发 ESM。`vp pack` 构建到 `dist/`，同时产出 `.d.mts`。`exports` 只指向 `dist`，`sideEffects: false`。
- 只发三个包：`modelbay`、`@modelbay/mcp`、`@modelbay/cli`。其余包标 `private`，只做代码边界，见 [0005](decisions/0005-three-published-packages.md)。
- 打包入口按目录自动探测：`src/index.ts`，`src/node/index.ts`（或 `src/node.ts`），`src/bin/*.ts`。各包共用 `definePackageConfig(import.meta.url)`。`modelbay` 额外传 `bundleWorkspace: true` 把内部包打进产物，按 `package.json` 的 `exports` 从 `src/platform/` 生成平台和平台的 `/node` 入口。
- 内部包的子路径只有 `"."` 和 `"./node"`。命令行入口放 `src/bin/`。
- 默认执行器的依赖版本统一在 `pnpm-workspace.yaml` 的 catalog 锁定，`shared` 和 `modelbay` 引用相同条目。变更后用 `pnpm pack` 检查发布包依赖已经解析成实际版本。
- 内部包的第三方依赖由 `modelbay` 一并声明：普通依赖进 `dependencies`，Node 专属依赖进可选 peer。`@modelbay/mcp`、`@modelbay/cli` 只依赖 `modelbay`，源码只从 `modelbay` 导入，保证依赖树里 core 只有一份。
- 测试和类型检查直接解析源码：`@modelbay/<包>` → `src/index.ts`，`@modelbay/<包>/node` → `src/node/index.ts`，`modelbay/<平台>` → `packages/modelbay/src/platform/<平台>.ts`。别名在 `vite.package.ts` 和 `tsconfig.base.json` 里统一配置，新包不用改。
- 各包共用 `tsconfig.package.json`，core 单独限制运行时类型。打包时每个包通过自己的 `tsconfig.build.json` 清空源码别名，只读取依赖已生成的声明。
- `zod` 是 `peerDependency`（`^4.6`）：宿主会把 core 的 schema 和自己的混用，装两份会出错。
- 只允许 MIT、Apache-2.0、BSD、ISC 许可的依赖。新增运行时依赖要在 PR 里说明用途。core 尽量不加依赖。
- 发布包的依赖和产物里不能引用 `private` 内部包。发布前每个包都要过 `publint` 和 `@arethetypeswrong/cli`，并且包目录里有 `README.md`、`LICENSE`（根 LICENSE 的副本），`repository.directory` 指向自己的目录（`pnpm check:packages`）。仓库地址是 `github.com/hoobnn/modelbay`，npm provenance 要求它和发布所在的仓库一致。

## 代码规则

### core 不绑定运行时

- `packages/core/tsconfig.json` 设 `"types": []`、`"lib": ["ES2023", "DOM"]`，用到 `Buffer`、`process` 就报类型错误。
- 只用 `fetch`、`Uint8Array`、`ReadableStream`、`AbortSignal`、`crypto.subtle` 这类各运行时都有的 API。`scripts/check-core-runtime.mjs` 扫描源码兜底。
- 平台包的根入口同样运行时无关。`sharp`、文件系统、对象存储 SDK、WebSocket 只能出现在 `src/node/`，并写成可选 peer 依赖、惰性导入。

### 声明

- 格式见 [0003](decisions/0003-capabilities-and-model-declarations.md)，写法见 [扩展指南](extending.md#新增或修改一个模型)。
- 模型参数、上下限、默认值、生命周期只写在声明里。适配器、MCP、CLI 都不能写默认模型，由 core 的 `selectDefaultModel()` 只从 `active` 模型里选（渠道级默认优先于声明级默认，见 0006）。
- TS 声明是唯一来源，不导出 JSON。上游文档对账直接从注册表读声明。

### 性能

- 声明在启动后不变，由它派生的结果可以缓存。校验模型专属参数用 `@modelbay/shared` 的 `validateOptions` 或 `optionsValidator`，它们按 schema 对象缓存校验器，不要在每次调用里执行 `z.fromJSONSchema`。调用方传入的 schema（如结构化输出）可能被改动，不缓存。
- 多个素材先全部检查，再用 `Promise.all` 一起上传。结果按输入顺序排列，提示词里的编号依赖这个顺序。
- 字节转 Base64 用 core 的 `toBase64` / `fromBase64`，运行时有原生实现时会直接使用。
- 命令行入口先调用 `enableCompileCache()`，再动态导入其余模块。静态导入会先执行，缓存就不起作用。

### 错误和日志

- 所有失败都抛 `ProviderError`。上游的原始错误码和信息放进 `cause` 或 `details`，不要丢掉。
- 库代码不写 `console.*`。进度和用量通过事件钩子上报。
- 错误信息、日志和测试快照里不能出现 key。

### 注释和文档语言

- 公开 API 的 TSDoc、各包 README、根 README 用英文。
- `docs/` 和代码内部注释用中文。

## 测试

- 测试放在各包的 `test/` 下（core 暂时和源码放在一起），只测行为，不联网。
- 请求构造、响应解析、错误映射用 `test/fixtures/` 里的录制数据，一个 JSON 文件记一次请求和响应。录制时把 `Authorization`、签名、key 和账号 ID 替换成 `<redacted>`。
- 声明自检在 `packages/modelbay/test/declarations.test.ts`，遍历注册表里的全部声明，新增模型不用写测试。
- MCP 的工具清单对照和 Skills 发现、读取的 stdio 检查在 `packages/mcp/test/`，说明见 [MCP 工具与 Skills](mcp.md)。
- 覆盖率按包统计：core 行覆盖不低于 90%，其余每个包不低于 80%（`scripts/check-coverage.mjs`）。`src/bin/` 不计入。
- [真实冒烟](../.github/workflows/smoke.yml)只能手动触发。当前覆盖方舟、百炼、MiniMax、OpenAI 和豆包语音，从 `smoke` 环境读取密钥，缺密钥的平台跳过。DeepSeek 暂未加入。`pnpm verify` 不触发真实生成。

## 命令

| 命令                      | 做什么                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`               | `vp check` + markdownlint                                                                                       |
| `pnpm format`             | 自动修复上面两项                                                                                                |
| `pnpm typecheck`          | 根目录（配置与脚本）和每个包的 `tsc`                                                                            |
| `pnpm test`               | `vp test`                                                                                                       |
| `pnpm build`              | 每个包 `vp pack`                                                                                                |
| `pnpm check:sources`      | 离线检查每个声明的来源都是白名单里的官方 https 地址并带核对日期                                                 |
| `pnpm upstream:audit`     | 现抓官方文档并与声明双向核对，报告写到 `.upstream-docs/`，见 [上游文档对账](upstream.md)                        |
| `pnpm check:execution`    | 构建后检查执行层导入、公开声明和禁用 AI SDK 的离线调用                                                          |
| `pnpm check:coverage`     | 按包检查覆盖率门槛，先跑 `pnpm test:coverage`                                                                   |
| `pnpm check:packages`     | 构建后对三个发布包跑 `publint` 和 `attw`，并检查没有引用内部包                                                  |
| `pnpm check:licenses`     | 检查运行时依赖的许可证                                                                                          |
| `pnpm check:core-runtime` | 检查 core 没有使用 Node 专属 API                                                                                |
| `pnpm verify`             | dedupe、lint、typecheck、带覆盖率的测试、按包覆盖率、来源检查、build、包发布、执行层隔离、许可、core 运行时隔离 |

PR 合并前 `pnpm verify` 必须通过，CI 跑的就是这一条。

## 上游文档对账

`.github/workflows/upstream-docs.yml` 每天跑一次：现抓官方文档，抽取模型清单和下线信息，与声明双向核对。生命周期变更开草稿 PR，套餐变化和声明缺失按平台提醒。每天用同一轮结果更新全平台新模型汇总。仓库里不存文档内容，也不存上一次的结果。定时任务不合并、不发布。做法和处理差距的要点见 [上游文档对账](upstream.md)。

## 和下游项目联调

- 下游项目的主分支只能依赖已经发布的 `modelbay` / `@modelbay/mcp` / `@modelbay/cli` 版本号。
- 发布之前，在下游项目功能分支根目录的 `pnpm-workspace.yaml` 里加 `overrides`，例如 `"modelbay": "link:../modelbay/packages/modelbay"`，路径按下游项目根目录解析，并先在 modelbay 仓库里 `pnpm build`。这一行不能合进下游的主分支。

## Git

- 不直接往 main 提交。一个改动一个分支，通过 PR 合并。分支名用 `<type>/<短描述>`。
- 提交信息格式：`<emoji> type(scope): 中文 subject`，由 commitlint 检查。scope 用包名去掉 `@modelbay/` 前缀，仓库级改动用 `repo`，纯文档用 `docs`。
- 加 `Co-Authored-By` trailer，写当前 agent 自己的署名行。不加会话链接，也不加「Generated with」之类的标语。
- 改了对外行为的 PR 要附一个 changeset。

## 版本与发布

- 三个发布包同一个版本号（changesets 的 `fixed` 组）。内部包不记版本、不打标签（`privatePackages`），改内部包的 changeset 写 `modelbay`。
- 1.0 之前都是 `0.x`：不兼容的改动升次版本号，兼容的新增和修复升修订号。什么时候发 1.0 由维护者决定。
- 发布通过 `.github/workflows/release.yml` 手动触发，绑定需要审批的 `release` 环境，用 npm trusted publishing（OIDC）鉴权，不存 npm token，provenance 自动生成。**每次发布都要维护者批准**，agent 不能执行 `npm publish`，也不手动打发布标签。
- 发布步骤是 `scripts/publish-packages.mjs`：按 `modelbay` → `@modelbay/mcp` → `@modelbay/cli` 的顺序 `pnpm pack` 再 `npm publish <tarball>`，npm 上已有的版本跳过，`dry_run` 只预演不上传。不用 `changeset publish`，因为它走 `pnpm publish`，而 npm 只给 npm CLI 文档化了 OIDC 和自动 provenance。
- 每个发布包在 npm 上都要登记 trusted publisher（仓库 `hoobnn/modelbay`、工作流 `release.yml`、环境 `release`）。新增发布包时由维护者执行，需要 2FA：

  ```sh
  npm trust github <包名> --repository hoobnn/modelbay --file release.yml --environment release --allow-publish
  ```

- 三个包都发布成功后，`release.yml` 自动在发布的提交上打 `modelbay@<版本>` 标签并推送；标签已存在就跳过，dry run 不打。
