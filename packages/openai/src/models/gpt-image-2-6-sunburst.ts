import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'openai/gpt-image-2.6-sunburst',
  id: 'gpt-image-2.6-sunburst',
  title: 'gpt-image-2.6-sunburst',
  capabilities: ['image.generate', 'image.edit'],
  description: '支持多参考图与蒙版引导编辑；蒙版边界不保证像素级保留。',
  limits: {
    // https://developers.openai.com/api/docs/guides/image-generation （2026-12-15）
    // Size and quality options：2.6 两款的边长须为 16 的倍数且不超过 3840，
    // 宽高比 1:3–3:1，总像素 655360–8294400。动画的整次请求预算由上游检查。
    customSize: { min: 16, max: 3840, multiple: 16 },
    image: {
      size: {
        minPixels: 655360,
        maxPixels: 8294400,
        minRatio: 0.3333333333333333,
        maxRatio: 3,
        auto: true,
      },
    },
    promptMaxLength: 32000,
    aspectRatios: ['1:1', '3:2', '2:3', '16:9', '9:16'],
    count: { max: 10 },
    references: { max: 16 },
    seed: false,
  },
  optionsSchema: {
    type: 'object',
    properties: {
      // 2026-12-19 核对多轮编辑与 JSON 字段限制：
      // https://developers.openai.com/api/docs/guides/image-generation#stable-multi-turn-edits
      // https://developers.openai.com/api/reference/resources/images/methods/edit
      store: {
        title: '保存本轮图片编辑',
        type: 'boolean',
        description: '仅限编辑请求。项目须支持保存。设为 false 可跳过本轮保存。',
      },
      previous_request_id: {
        title: '上次保存的编辑请求 ID',
        type: 'string',
        minLength: 1,
        maxLength: 128,
        description: '取同项目最近一次保存的 request_id，省略参考图可复用上次图片。',
      },
      encrypted_edit_state: {
        title: '上轮图片的加密编辑状态',
        type: 'string',
        minLength: 1,
        maxLength: 33555456,
        description: '与上轮返回的图片一起原样提交，图片放在参考图首位。',
        'x-editState': { formats: ['png', 'jpeg', 'webp'], count: 1, maxImages: 2 },
      },
      return_edit_state: {
        title: '返回本轮加密编辑状态',
        type: 'boolean',
        description:
          'Modelbay 本地选项。仅在需要继续编辑时开启，状态可能很大，需与图片一同妥善保管。',
      },
      quality: {
        title: '画质',
        type: 'string',
        enum: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
        default: 'auto',
      },
      size: {
        title: '输出尺寸',
        type: 'string',
        pattern: '^(auto|[1-9][0-9]*x[1-9][0-9]*)$',
        default: 'auto',
        'x-multiple': 16,
        'x-aspectRatioSizes': {
          '1:1': '1024x1024',
          '3:2': '1536x1024',
          '2:3': '1024x1536',
          '16:9': '1536x864',
          '9:16': '864x1536',
        },
      },
      complexity: {
        title: '构图复杂度',
        type: 'string',
        enum: ['low', 'medium', 'high'],
        default: 'high',
      },
      // 图片指南与生成、编辑接口均为 2–16 帧，帧间隔按指南（2026-12-15）。
      // https://developers.openai.com/api/reference/resources/images/methods/edit
      frame_count: { title: 'GIF 帧数', type: 'integer', minimum: 2, maximum: 16, default: 9 },
      frame_duration_ms: {
        title: 'GIF 帧间隔',
        type: 'integer',
        minimum: 20,
        maximum: 2000,
        default: 200,
      },
      svg: {
        title: 'SVG 作者设置',
        type: 'object',
        required: ['model'],
        properties: {
          model: { type: 'string', minLength: 1 },
          reasoning: {
            type: 'object',
            properties: {
              effort: {
                type: 'string',
                enum: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
              },
            },
          },
        },
      },
      output_compression: { title: '输出压缩', type: 'integer', minimum: 0, maximum: 100 },
      moderation: { title: '内容过滤', type: 'string', enum: ['auto', 'low'] },
      safety_identifier: { title: '安全标识', type: 'string', maxLength: 128 },
      markup: {
        title: '标记层',
        type: 'object',
        properties: { image_url: { type: 'string' }, file_id: { type: 'string' } },
      },
      background: { title: '背景', type: 'string', enum: ['auto', 'opaque', 'transparent'] },
      output_format: {
        title: '输出格式',
        type: 'string',
        enum: ['png', 'jpeg', 'webp', 'svg', 'gif'],
        default: 'png',
      },
    },
  },
  // 默认选型依据（2026-11-19）：https://developers.openai.com/api/docs/guides/image-generation
  default: true,
  channels: [{ channel: 'openai', id: 'gpt-image-2.6-sunburst' }],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://developers.openai.com/api/docs/guides/image-generation',
      checkedAt: '2026-12-15',
    },
  },
  source: {
    url: 'https://developers.openai.com/api/docs/guides/image-generation',
    checkedAt: '2026-12-19',
  },
} satisfies ModelDeclaration
