import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/kimi-k3.1-pro',
  id: 'kimi-k3.1-pro',
  title: 'kimi-k3.1-pro',
  capabilities: ['text.chat'],
  features: ['tools', 'structured', 'vision'],
  // 上下文窗口与最大输出：按量渠道见 https://docs.volcengine.com/docs/ark/model-list?lang=zh「kimi-k3-1-pro-261024」行，
  // 写「上下文窗口: 1024k」「最大回答(默认 4k): 1024k」，2026-11-24 核对原文；套餐渠道见
  // https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview「支持模型及 Harness」表，
  // 写「上下文窗口：1024k」「最大输出：1024k」，2026-11-24 核对原文。
  // 特性按「kimi-k3-1-pro-261024」行的能力列（多模态理解 / 工具调用 / 结构化输出）填写，2026-11-11 核对。
  // 套餐页未定义 K，按 1000 换算（1024K 记 1024000）；按量渠道的换算见下方。
  contextWindow: 1024000,
  maxOutputTokens: 1024000,
  // 套餐页未单列最大输入，沿用按量列表页的 1024K，按 1000 换算。
  maxInputTokens: 1024000,
  channels: [
    {
      channel: 'ark',
      id: 'kimi-k3-1-pro-261024',
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-25 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 1024K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按量渠道按 K = 1024 换算。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 1048576,
      // 同一页写明 kimi-k3-1-pro-261024 的 temperature 固定为 1.0、top_p 固定为 0.95，传入其他取值会报错。
      limits: { temperature: false, topP: false },
    },
    {
      channel: 'ark-plan',
      id: 'kimi-k3.1-pro',
      agentOnly: true,
      description: 'Agent Plan 套餐文本模型，仅用于内置 Agent；可用性取决于套餐档位',
      // 套餐「输入模态」也列有图片，沿用上方的 vision（2026-12-15）。
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-15',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
      checkedAt: '2026-11-11',
    },
  },
  source: {
    url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
