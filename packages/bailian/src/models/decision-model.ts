import type { ModelDeclaration } from '@modelbay/core'
import { bailianPersonalSource, qwenPersonalSource } from '../plan-sources'

export default {
  canonicalId: 'aliyun/decision-model',
  id: 'decision-model',
  title: 'decision-model',
  capabilities: [],
  native: ['decision'],
  description: '结构化决策，支持分类、概率估计和等级评分。',
  optionsSchema: {
    type: 'object',
    properties: {
      state: { title: '待判定内容', type: ['string', 'object', 'array'] },
      image: {
        title: '单图',
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
      images: {
        title: '多图',
        type: 'array',
        maxItems: 16,
        items: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      },
      questions: {
        title: '问题表',
        type: 'object',
        minProperties: 1,
        additionalProperties: {
          type: 'object',
          required: ['type', 'instructions'],
          properties: {
            type: { type: 'string', enum: ['choice', 'noul', 'score'] },
            instructions: { type: 'string', minLength: 1 },
            criteria: {},
            images: {
              type: 'array',
              maxItems: 4,
              items: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
            },
          },
        },
      },
    },
    required: ['state', 'questions'],
  },
  channels: [
    {
      channel: 'bailian-plan',
      id: 'decision-model',
      agentOnly: true,
      endpoint: '/compatible-mode/v1/systemone',
      source: bailianPersonalSource,
    },
    {
      channel: 'qwen-plan',
      id: 'decision-model',
      agentOnly: true,
      endpoint: '/compatible-mode/v1/systemone',
      source: qwenPersonalSource,
    },
    // 放在套餐之后：SDK 里不带渠道前缀的 decision-model 仍解析到套餐
    {
      channel: 'bailian',
      id: 'decision-model',
      endpoint: '/compatible-mode/v1/systemone',
      source: {
        url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/decision-model-api',
        checkedAt: '2026-12-22',
      },
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-decision-model',
      checkedAt: '2026-12-18',
    },
  },
  source: {
    url: 'https://docs.bailian.console.aliyun.com/zh/model-studio/token-plan-decision-model',
    checkedAt: '2026-12-18',
  },
} satisfies ModelDeclaration
