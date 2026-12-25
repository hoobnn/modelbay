import type { ModelDeclaration } from '@modelbay/core'

export default {
  canonicalId: 'volc/glm-5.4',
  id: 'glm-5.4',
  title: 'glm-5.4',
  capabilities: ['text.chat'],
  // 按量与套餐目录均列出 1024K 上下文、128K 最大输出。套餐页未定义 K，按 1000 换算；按量渠道见下方（2026-12-25 核对）。
  contextWindow: 1024000,
  maxOutputTokens: 128000,
  channels: [
    {
      channel: 'ark-plan',
      id: 'glm-5.4',
      agentOnly: true,
      // 套餐概览页 glm-5.4 的输入模态列出文本、图片和视频，2026-11-23 的更新说明写「新增视觉能力」。
      // 该页未列工具调用和结构化输出，不据按量渠道推断。
      features: ['vision'],
      description: 'Agent Plan 套餐文本模型，仅用于内置 Agent；可用性取决于套餐档位',
      source: {
        url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
        checkedAt: '2026-12-25',
      },
    },
    {
      channel: 'ark',
      id: 'glm-5-4-261123',
      features: ['tools', 'vision', 'structured'],
      // https://docs.volcengine.com/docs/ark/model-list?lang=zh
      // 2026-12-25 核对「上下文窗口: 1024K」「最大输入: 1024K」「最大输出: 128K」。
      // https://docs.volcengine.com/docs/ark/chat-api?lang=zh
      // max_tokens 默认值写「131072（128K）」，据此按量渠道按 K = 1024 换算。
      contextWindow: 1048576,
      maxInputTokens: 1048576,
      maxOutputTokens: 131072,
      source: {
        url: 'https://docs.volcengine.com/docs/ark/model-list?lang=zh',
        checkedAt: '2026-12-25',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
      checkedAt: '2026-12-04',
    },
  },
  source: {
    url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-personal-plan-overview',
    checkedAt: '2026-12-25',
  },
} satisfies ModelDeclaration
