import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/doubao-seed-evolving',
  id: 'doubao-seed-evolving',
  title: 'Doubao Seed Evolving（快速迭代）',
  capabilities: ['text.chat'],
  features: ['tools', 'vision', 'structured'],
  // 上下文窗口与最大输出：按量渠道见 https://docs.volcengine.com/docs/ark/model-list?lang=zh「doubao-seed-evolving」行，
  // 写「上下文窗口: 1024k」「最大回答: 256k」；套餐渠道见
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview「支持模型及 Harness」表，写「上下文窗口：1024k」「最大输出：256k」。两个渠道一致，2026-11-24 核对原文。
  // 套餐页未定义 K，按 1000 换算（1024K 记 1024000）；按量渠道的换算见下方。
  contextWindow: 1024000,
  maxOutputTokens: 256000,
  // 套餐页未单列最大输入，沿用按量列表页的 1024K，按 1000 换算。
  maxInputTokens: 1024000,
  optionsSchema: responsesOptions,
  channels: [
    {
      channel: 'ark',
      id: 'doubao-seed-evolving',
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-25 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 256K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按量渠道按 K = 1024 换算。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 262144,
    },
    {
      channel: 'ark-plan',
      id: 'doubao-seed-evolving',
      title: 'doubao-seed-evolving',
      description: 'Agent Plan 套餐文本模型，仅用于内置 Agent；可用性取决于套餐档位',
      agentOnly: true,
      omitOptions: ['web_search', 'previous_response_id', 'max_tool_calls'],
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-11-05',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-11-05',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
