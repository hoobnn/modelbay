import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

/**
 * qwen-image-3.5：文生图与图像编辑，支持持续编辑和透明背景。
 *
 * 来源（2027-01-01 核对）：
 * - https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference
 *   「Qwen-Image 3.5 和 2.1 系列支持 1～10 张参考图」；prompt_extend_mode「3.5 默认为 agent」「支持文生图和图像编辑」；
 *   consistent_edit 与 force_rgba 互斥，均默认 false；negative_prompt「仅 Qwen-Image 3.0 系列支持」
 */
export default {
  canonicalId: 'aliyun/qwen-image-3.5',
  id: 'qwen-image-3.5',
  title: 'qwen-image-3.5',
  description:
    '图像生成与编辑：最多 10 张参考图，支持多轮持续编辑（consistent_edit）和透明背景输出（force_rgba）。',
  capabilities: ['image.generate'],
  limits: {
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'],
    resolutions: ['1K', '2K'],
    count: { max: 6 },
    references: { max: 10 },
    seed: { min: 0, max: 2147483647 },
    negativePrompt: false,
    image: {
      resolutionRequiresAspectRatio: true,
      size: { minPixels: 262144, maxPixels: 4194304, minRatio: 0.125, maxRatio: 8, auto: true },
    },
  },
  optionsSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      size: {
        title: '自定义尺寸',
        placeholder: '如 2048*2048 或 auto',
        description: '留空用画幅 / 分辨率；填写后优先于画幅和分辨率',
        type: 'string',
      },
      prompt_extend: { title: '提示词扩写', type: 'boolean' },
      prompt_extend_mode: {
        title: '扩写方式',
        description: '官方默认 agent，文生图和图像编辑都可用',
        labels: { direct: '直接增强', agent: '智能体增强' },
        type: 'string',
        enum: ['direct', 'agent'],
      },
      enable_thinking: { title: '思考模式', type: 'boolean' },
      consistent_edit: {
        title: '持续编辑',
        description:
          '尽量保留未指定修改的区域；必须有参考图，建议只传一张（上一轮的输出）。不能与透明背景同时开启',
        type: 'boolean',
      },
      force_rgba: {
        title: '透明背景',
        description: '强制输出带透明通道的 PNG，在提示词里写明哪些区域透明。不能与持续编辑同时开启',
        type: 'boolean',
      },
      watermark: { title: '水印', type: 'boolean' },
    },
  },
  channels: [
    { channel: 'bailian', id: 'qwen-image-3.5' },
    {
      channel: 'bailian-plan',
      id: 'qwen-image-3.5',
      agentOnly: true,
      source: bailianPersonalSource,
    },
    { channel: 'qwen-plan', id: 'qwen-image-3.5', agentOnly: true, source: qwenPersonalSource },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/image-model', checkedAt: '2027-01-01' },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference',
    checkedAt: '2027-01-01',
  },
} satisfies ModelDeclaration
