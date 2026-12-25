# OpenAI 接入核对

2026-12-25 复核。下面的默认值属于 Modelbay，取自[模型声明](../packages/openai/src/models/index.ts)。账号能否使用某个模型、档位或预览功能由 OpenAI 决定。

## 对话与生命周期

- 官方渠道对话默认用 [`openai:gpt-6.3-astra`](https://developers.openai.com/api/docs/models/gpt-6.3-astra)，与官方[推理指南](https://developers.openai.com/api/docs/guides/reasoning)的推荐一致。6.3 不支持 `ultrafast`，按[迁移指南](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra)改用 `fast`，或显式选择 `openai:gpt-6.2-astra`。
- [GPT-6.2 Astra](https://developers.openai.com/api/docs/models/gpt-6.2-astra) 和 [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) 明确拒绝 `none`。归一化入口校验 `reasoning_effort`，传入原生 `reasoning.effort` 时以后者为准。6.1 Terra 和 6 Luna 仍可用 `none`。
- 当前目录中只有 6.1 Sol 的声明列出 `reasoning_context: 'all_turns'`。上下文、摘要、回答详略、推理强度和服务档位请按所选型号查看。
- [下线公告](https://developers.openai.com/api/docs/deprecations)中出现的迁移目标不自动继承原服务的停服时间。GPT-6.2 Sol、GPT-6.1 Terra 和 GPT-6 Luna 保持可选。
- 归一化对话返回文本、函数调用或结构化 JSON。要保存原生条目、引用、摘要、响应 ID，或要使用内置工具、后台生成和压缩，使用 `native('raw-request')` 并保留原始结果。[后台模式](https://developers.openai.com/api/docs/guides/background)即使设置 `store: false` 也会临时保存响应，供客户端按 ID 查询。

## 图片生成与编辑

默认图片模型是 `openai:gpt-image-2.6-sunburst`。2.6 和 2.5 的 Sunburst、Flare 都支持 `auto`、`low`、`medium`、`high`、`xhigh` 和 `max`。自定义宽高须为 16 的倍数，单边不超过 3840 像素，宽高比在 1:3 至 3:1 之间，总像素在 655,360 至 8,294,400 之间。传 `auto` 时由 API 选尺寸。

| 场景       | 使用方式                                                 | 限制                                                                                             |
| ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 文生图     | `image.generate` 调用 `/images/generations`              | 透明背景要求 PNG 或 WebP，压缩参数只用于 JPEG 或 WebP                                            |
| 参考图编辑 | `image.generate` 提供 `references`，改用 `/images/edits` | 输入为 PNG、JPEG 或 WebP，标记层须为与首张图方向和尺寸匹配的透明 PNG                             |
| 蒙版编辑   | `image.edit`，从 `modelbay/openai/node` 注入转换器       | 白色重绘蒙版转成 alpha 蒙版，不能同时传 `markup`                                                 |
| 2.6 SVG    | `output_format: 'svg'`，可用静态参考图                   | 仅一张。指定 `svg.model` 需要项目权限                                                            |
| 2.6 GIF    | `output_format: 'gif'`，可用静态参考图                   | 不支持蒙版。2–16 帧，帧间隔 20–2000 毫秒，默认 9 帧、200 毫秒。整次请求的动画像素预算由 API 校验 |

归一化图片接口返回完整文件，不接受流式或局部图片参数。验证使用注入的离线响应，覆盖请求端点、参数、格式、用量和错误路径，未调用付费接口。

### 多轮图片编辑

2026-12-19 核对[多轮编辑指南](https://developers.openai.com/api/docs/guides/image-generation#stable-multi-turn-edits)和[编辑接口](https://developers.openai.com/api/reference/resources/images/methods/edit)。SDK 和 CLI 通过 `image.generate` 的 `input.extra` 传参数，MCP 用 `generate_image` 的同名顶层字段，参考图用 `images`。

- **按请求 ID 续编**。项目支持保存时，使用 GPT Image 2.6 Sunburst，首轮传参考图和 `store: true`。从附加的 JSON 输出取 `request_id`，下一轮在同一项目用 `previous_request_id` 和新提示词调用，省略参考图即可复用已保存的图片。每次都用最近一轮的 ID。整条序列在首次保存 30 天后过期。
- **随图传递状态**。GPT Image 2.6 Sunburst 和 Flare 都可从生成或编辑开始。设 `return_edit_state: true` 后，若返回的 JSON 含 `encrypted_edit_state`，下一轮原样回传，并将同一响应的图片放在参考图首位。可再带一张辅助图，需要时逐轮重传。每轮输出一张 PNG、JPEG 或 WebP，不用蒙版或标记层。保持组织、项目和区域一致。状态和图片应同等保管，缺少状态时可用最新图片开始新序列。

Modelbay 默认不添加 `store`。支持保存的项目会按 OpenAI 默认策略保存符合条件的编辑，可用 `store: false` 跳过本轮。零数据保留（ZDR）项目忽略保存和请求 ID 参数，应使用随图传递状态的方式。收到请求 ID 并不保证服务端已经保存。续编会增加输入 token 用量。

## 官方依据

| 内容                            | 来源                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GPT-6 与 6.1 的参数             | [GPT-6 指南](https://developers.openai.com/api/docs/guides/latest-model)、[Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol)、[Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra)、[Astra](https://developers.openai.com/api/docs/models/gpt-6-astra)、[Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) |
| 推理模式、摘要与上下文          | [Reasoning](https://developers.openai.com/api/docs/guides/reasoning)                                                                                                                                                                                                                                                                                   |
| API 路线与状态                  | [迁移指南](https://developers.openai.com/api/docs/guides/migrate-to-responses)、[后台生成](https://developers.openai.com/api/docs/guides/background)、[上下文压缩](https://developers.openai.com/api/docs/guides/compaction)                                                                                                                           |
| 缓存参数                        | [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)                                                                                                                                                                                                                                                                         |
| GPT Image 2.6                   | [2.6 Sunburst](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst)、[2.6 Flare](https://developers.openai.com/api/docs/models/gpt-image-2.6-flare)                                                                                                                                                                                   |
| 图片格式、复杂度、markup 与尺寸 | [图片指南](https://developers.openai.com/api/docs/guides/image-generation)、[生成参考](https://developers.openai.com/api/reference/resources/images/methods/generate)、[编辑参考](https://developers.openai.com/api/reference/resources/images/methods/edit)                                                                                           |
