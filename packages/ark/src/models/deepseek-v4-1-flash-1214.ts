import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/deepseek-v4.1-flash-1214',
  id: 'deepseek-v4.1-flash-1214',
  title: 'DeepSeek V4.1 Flash 1214',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 2026-12-18 核对「上下文窗口：1024K」「最大输出：384K」。套餐页未单列最大输入，未定义 K，按 1000 换算。
  contextWindow: 1024000,
  maxOutputTokens: 384000,
  optionsSchema: responsesOptions,
  channels: [
    {
      channel: 'ark-plan',
      id: 'deepseek-v4.1-flash-1214',
      // 0.8.2 中该 ID 只走套餐，新增按量渠道后保留已有调用的计费路径。
      bindUnprefixedId: true,
      agentOnly: true,
      description: 'Agent Plan 个人版各档位均支持，仅供内置 Agent 使用',
      omitOptions: ['web_search', 'previous_response_id', 'max_tool_calls'],
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-18',
      },
    },
    {
      channel: 'ark',
      id: 'deepseek-v4-1-flash-261214',
      // 兼容 0.8.3 的按量 ID。声明级别名会让无前缀调用命中排在首位的套餐渠道。
      legacyIds: ['deepseek-v4-1-flash-1214-261214'],
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-18 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 384K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按 K = 1024 换算按量上限。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 393216,
      source: {
        url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
        checkedAt: '2026-12-18',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/agent-plan-personal-feature-release?lang=zh',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
