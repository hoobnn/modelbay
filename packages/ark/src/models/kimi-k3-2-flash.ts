import type { ModelDeclaration } from '@modelbay/core'
import { responsesOptions } from './options/responses'

export default {
  canonicalId: 'volc/kimi-k3.2-flash',
  id: 'kimi-k3.2-flash',
  title: 'Kimi K3.2 Flash',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview
  // 「支持模型及 Harness」的 kimi-k3.2-flash 行写「上下文窗口：1049K」「最大输出：1024K」，输入含图片。
  // 2026-12-30 核对，套餐页未定义 K 的进制，按 1000 换算，未单独公布最大输入。
  contextWindow: 1049000,
  maxOutputTokens: 1024000,
  // 模型列表「工具调用能力」表的 kimi-k3-2-flash-261221 行支持联网内容插件（2026-12-30 核对）。
  optionsSchema: responsesOptions,
  channels: [
    {
      channel: 'ark-plan',
      id: 'kimi-k3.2-flash',
      // 该 ID 原先只走套餐，新增按量渠道后保留已有调用的计费路径。
      bindUnprefixedId: true,
      agentOnly: true,
      description: 'Agent Plan 套餐文本模型，仅供内置 Agent 使用',
      omitOptions: ['web_search', 'previous_response_id', 'max_tool_calls'],
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-30',
      },
    },
    {
      channel: 'ark',
      id: 'kimi-k3-2-flash-261221',
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-30 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 1024K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按 K = 1024 换算按量上限。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 1048576,
      // 同一页写明 temperature 固定为 1.0，传入其他取值会报错；top_p 可调，范围 [0, 1]，默认 0.95。
      limits: { temperature: false },
      source: {
        url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
        checkedAt: '2026-12-30',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
      checkedAt: '2026-12-30',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-30',
  },
} satisfies ModelDeclaration
