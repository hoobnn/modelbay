/**
 * OpenAI MCP 工具定义（手写源码）。
 *
 * 这里只写与模型无关的平台特有部分：字段形状、参数含义。
 * 与模型有关的部分（可选模型 ID、默认值、画幅 / 张数 / 参考图等上下限、生命周期提示）
 * 由 `@modelbay/mcp` 在运行时从 `ModelDeclaration` 派生，改声明就跟着变。
 *
 * 只覆盖官方渠道（`openai`）；OpenAI 兼容渠道的模型 ID 由使用方自定，没有声明可派生。
 */
import type { ToolSpec } from '@modelbay/core'
import { CHAT_FIELDS, mapToolExtras, nullable, nullableArray, toolHelp } from '@modelbay/shared'

export const openaiTools: ToolSpec[] = [
  {
    name: 'chat',
    unified: { task: 'chat' },
    summary: '通过 Responses API 进行文本或看图对话。history 传历史消息，按 token 计费。',
    description:
      '调用 OpenAI 官方对话模型（Responses API）。history 用 Chat 消息格式，不含本轮 prompt，工具不保存对话；images 支持本地路径或 URL。\n' +
      'reasoning_effort 控制思考强度，verbosity 控制回答详略；默认 store=false，不在 OpenAI 侧保存响应。\n' +
      '其他声明字段（service_tier、prompt_cache_key、previous_response_id、truncation 等）可直接传或放 parameters，按声明校验取值；parameters 里声明外的字段原样传给 Responses API。\n' +
      '返回 content、reasoning、usage，按 token 计费。完整用法见 get_tool_help。\n',
    capability: 'text.chat',
    // 字段名与取值见各模型声明的 optionsSchema。
    // 来源：https://developers.openai.com/api/docs/models/gpt-6.1-terra（核对日期 2026-11-05）
    mapArguments: (args) => mapToolExtras(args, CHAT_FIELDS),
    inputSchema: {
      type: 'object',
      title: 'chatArguments',
      properties: {
        prompt: { type: 'string' },
        model: { type: 'string' },
        system: nullable('string'),
        history: nullableArray('object'),
        images: nullableArray('string'),
        reasoning_effort: nullable('string'),
        verbosity: nullable('string'),
        max_tokens: nullable('integer'),
        parameters: nullable('object'),
      },
      required: ['prompt'],
    },
  },
  {
    name: 'embed',
    unified: { task: 'embed' },
    summary: '把文本列表转成向量，按输入 token 计费。',
    description:
      'OpenAI 文本向量化。texts 是非空文本列表，一次最多 2048 条，每条最多 8192 token。\n' +
      'dimensions 缩短向量，上限是模型的默认维度。换模型后需重新向量化已有内容，不同模型的向量不能混用。\n' +
      '返回 data（每条带 index，对应 texts 的顺序）和 usage。按输入 token 计费，不自动建索引。\n',
    capability: 'text.embed',
    // 来源：https://developers.openai.com/api/reference/resources/embeddings/methods/create（核对日期 2026-12-22）
    mapArguments: (args) => mapToolExtras(args, ['texts']),
    inputSchema: {
      type: 'object',
      title: 'embedArguments',
      properties: {
        texts: { type: 'array', items: { type: 'string' } },
        model: { type: 'string' },
        dimensions: nullable('integer'),
        parameters: nullable('object'),
      },
      required: ['texts'],
    },
  },
  {
    name: 'generate_image',
    unified: { task: 'image', params: { count: 'n' } },
    summary:
      '按张数和画质计费生成图片。传 images 编辑，previous_request_id 续编。加密状态按需返回，详见 get_tool_help。',
    description:
      '调用 OpenAI 生图模型生成图片；传 images（本地路径或 URL）时按参考图编辑。\n' +
      'aspect_ratio 选画幅，size 填 auto 或 宽x高（优先于 aspect_ratio），n 为张数；quality、background（transparent 需 png/webp）、output_format（png/jpeg/webp/svg/gif）直接对应接口字段。\n' +
      '多轮编辑可用 previous_request_id 复用已保存的图片，或把上轮图片和 encrypted_edit_state 一起传入。需要取回加密状态时才开启 return_edit_state。\n' +
      '其他声明支持的字段（complexity、output_compression、moderation、frame_count 等）可直接传或放 parameters，声明外的字段会报错。\n' +
      '同步返回结果，不建任务记录；给 out_dir 时落盘。按张数与画质计费。完整用法见 get_tool_help。\n',
    capability: 'image.generate',
    // 适配器从 extra.aspectRatio / extra.size 换算尺寸，其余字段按声明 optionsSchema 透传。
    // 来源：https://developers.openai.com/api/docs/guides/image-generation（核对日期 2026-11-05）
    mapArguments: (args) =>
      mapToolExtras(args, ['prompt', 'images', 'n'], { rename: { aspect_ratio: 'aspectRatio' } }),
    modelParams: { aspect_ratio: 'aspectRatio', n: 'count', images: 'references' },
    inputSchema: {
      type: 'object',
      title: 'generate_imageArguments',
      properties: {
        prompt: { type: 'string' },
        model: { type: 'string' },
        images: nullableArray('string'),
        aspect_ratio: nullable('string'),
        size: nullable('string'),
        n: nullable('integer'),
        quality: nullable('string'),
        background: nullable('string'),
        output_format: nullable('string'),
        out_dir: nullable('string'),
        parameters: nullable('object'),
      },
      required: ['prompt'],
    },
  },
  toolHelp(),
  {
    name: 'list_capabilities',
    description: '列出本 MCP 的 OpenAI 能力和官方来源，不联网，不代表当前账号权限。',
    inputSchema: { type: 'object', title: 'list_capabilitiesArguments', properties: {} },
  },
]
