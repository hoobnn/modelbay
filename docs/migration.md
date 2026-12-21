# 从 0.8.x 迁移

仅使用 `createModelbay().generate()`、CLI 或 MCP 工具时，继续使用原有渠道名、密钥和模型 ID。直接使用旧插件接口或根入口的画布类型时，请按下表迁移。变动遵循 [0001 的职责划分](decisions/0001-single-implementation-architecture.md)。

## 平台接入

| 原接口                                          | 迁移方式                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ProviderDefinition`、`defineProvider`          | 用 `defineAdapter` 实现 `PlatformAdapter`，通过 `createModelbay({ adapters })` 注入。内置平台再用 `definePlatform` 注册模型、渠道和密钥 |
| `ProviderRequest`、`ProviderContext`            | 改用 `AdapterRequest`、`AdapterContext` 和 `createAdapterContext`。调用方按需提供 `files`、`assets` 或 `socket`                         |
| `SecretSpec`、`providerConfigured`              | 将可选的鉴权组合写在 `PlatformSecrets.required`，同一组要全部配置。用 `readSecrets` 读取，`missingSecrets` 返回空数组时凭据就绪         |
| `PLUGIN_API_VERSION`、`nodeKey`、`parseNodeKey` | 插件版本和节点标识由宿主维护                                                                                                            |

仅替换一类模型的执行方式时，直接传 `createModelbay({ executor })`，详见[扩展指南](extending.md#优先复用-vercel-ai-sdk)。

## 渠道与模型 ID

`modelRef(channel, model)` 使用计费渠道名，例如 `ark-plan`。`parseModelRef` 的结果字段从 `provider` 改为 `channel`，按第一个冒号拆分。缺失渠道或模型时返回 `null`。需要从原始 ID 去掉已知渠道前缀时，用 `stripModelChannel` 指定允许的渠道，保留模型自己的版本标签。

```ts
import { modelRef, parseModelRef, stripModelChannel } from 'modelbay'

const ref = modelRef('openai-compatible', 'team/my-model:v2')
const target = parseModelRef(ref)
const id = stripModelChannel(ref, ['openai-compatible'])
// target?.channel === 'openai-compatible'
// target?.model === id && id === 'team/my-model:v2'
```

## 素材与参数

- 将 `AssetRef` 限定为 `assetId`、`kind` 和可选的 `mime`。原先的 `compositionSource` 由宿主单独保存。文件内容通过 `AssetSource` 或 `files.read` 提供，媒体元数据使用 `LoadedFile`。
- `referenceMediaNumbering`、`referenceNumbering` 接收按模型输入顺序排列的 `AssetRef[]`，依据 `kind` 编号。先在宿主过滤文本和 JSON 端口值。
- 删除 `selectedImageOptions`。每次只传当前模型的选项。调用 `imageModelProblem` 时使用平铺的 `params.options`，调用 `videoModelProblem`、`videoTaskOverrides` 和视频的 `modelParamsProblem` 时使用 `params.extra`，与 SDK 的 `input.extra` 一致。`modelParamsProblem` 使用传入的模型声明确定模型 ID。

## 宿主负责的接口

这些接口未参与模型调用，已从 `modelbay` 根入口移除。需要相应功能的应用应在自己的编辑器或媒体服务里维护它们。

| 范围       | 移除的导出                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 端口与来源 | `PortType`、`PortSpec`、`PortValue`、`PortValueMeta`、`portAccepts`、`CompositionSourceRef`、`CompositionSource`、`ClipProvenance`、`MediaResultIdentity` |
| 时间线合成 | `ComposeSpec`、`ComposeClip`、`ComposeAudio`、`ComposeOverlay`、`ComposeTransition`、`ComposeCue`、`composeAssetRefs`、`overlapping`                      |
| 字幕       | `SUBTITLE_ORIGINS`、`SubtitleOrigin`、`SubtitleStyle`、`SubtitlePlanEvidence`                                                                             |
| 探测和交付 | `MediaService`、`MediaInfo`、`DeliveryCheckRequest`、`VideoAnalysisOptions`                                                                               |
