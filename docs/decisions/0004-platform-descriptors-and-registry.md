# 0004：平台自描述与单一注册表；声明不导出 JSON

- 状态：已接受
- 日期：2026-11-05

## 背景

平台信息一度散落在好几处，各自维护：

- 汇总入口有一份平台清单和密钥名表，MCP 又有一份，两边对百炼 key 的叫法都不一样（`DASHSCOPE_API_KEY` 和 `BAILIAN_API_KEY`）。
- MCP 包里放着四个平台的工具目录和四个命令入口，加一个平台要改 MCP 包。
- Node 专属能力的子路径命名不统一（`/tos`、`/image-edit`、`/asr`、`/interpretation`、`/node`），注入方式也各不相同。
- 声明除了 TS 文件，还有一份导出到仓库的 JSON。生成脚本和手写的 TS 悄悄分了岔：JSON 只覆盖 85 个模型里的 66 个，上游文档监控读的正是这份 JSON，漏了 21 个。

## 决策

1. **平台自描述。** 每个平台包用 `definePlatform()` 导出平台键、标题、主渠道、静态模型目录 `models`、密钥规格、`createAdapters(options)` 和 MCP 工具定义。内置平台的静态目录与其适配器共用同一组声明，CI 会核对一致性。
2. **单一注册表。** `modelbay` 包的 `src/platforms.ts` 导出 `PLATFORMS`。汇总入口的默认适配器、环境变量读取、`doctor`，MCP 的命令，CLI，声明自检，上游文档对账，都只遍历它。
3. **Node 扩展一个约定。** 平台的 Node 专属能力放 `@modelbay/<平台>/node`，统一导出 `nodeOptions`，由 `modelbay/node` 加载后传给 `createAdapters()`。
4. **MCP 连接使用一个工具目录。** `modelbay-mcp <平台>` 读取平台工具定义，按连接启用的组生成工具清单、帮助、调用路由和 Skill 引用。统一入口复用同一份定义，见 [0007](0007-unified-mcp-entry.md)。
5. **模型声明通过 TypeScript 目录消费。** 文档对账直接读 `PlatformDescriptor.models`。适配器工厂在运行调用时注册渠道和宿主扩展。

## 理由

- 新平台的能力和目录由它自己的包提供。发布子路径、Node 注入和上游文档来源按 [扩展指南](../extending.md#新增一个平台) 登记。
- 同一个事实只写一处，不会再出现两份密钥名、两份声明不一致。
- 声明自检直接调用 core 的真实校验函数遍历注册表，不再维护一份平行的 JS 检查脚本。

## 代价与约束

- `modelbay` 打包全部内置平台。只用一个平台的调用方可以从 `modelbay/<平台>` 导入。
- `modelbay/node` 要静态写出每个平台 `/node` 子路径的导入，打包器才能解析，所以有 Node 扩展的新平台要在那里加一行。
- 别的语言或 UI 将来需要声明数据时，从注册表导出，不把导出物提交进仓库。
