import { definePlatform } from '@modelbay/core'
import { createBailianAdapter, type BailianAdapterOptions } from './adapter'
import { bailianTools } from './mcp/tools'
import { all } from './models/index'
import {
  createBailianPlanAdapter,
  createQwenPlanAdapter,
  PLAN_API_KEY,
  QWEN_PLAN_API_KEY,
} from './plan'

/** 百炼按量渠道与百炼、千问 AI 平台各自的 Token Plan。 */
export const bailianPlatform = definePlatform<BailianAdapterOptions>({
  key: 'bailian',
  title: 'Alibaba Bailian',
  primaryChannel: 'bailian',
  models: all,
  // 渠道就绪按环境变量名判断，按量渠道的别名也要列上
  channelSecrets: {
    bailian: ['BAILIAN_API_KEY', 'DASHSCOPE_API_KEY'],
    'bailian-plan': [PLAN_API_KEY],
    'qwen-plan': [QWEN_PLAN_API_KEY],
  },
  secrets: {
    required: [['BAILIAN_API_KEY'], [PLAN_API_KEY], [QWEN_PLAN_API_KEY]],
    optional: ['BAILIAN_BASE_URL', 'BAILIAN_POLL_INTERVAL_MS'],
    aliases: {
      BAILIAN_API_KEY: ['DASHSCOPE_API_KEY'],
      BAILIAN_BASE_URL: ['DASHSCOPE_BASE_URL'],
      BAILIAN_POLL_INTERVAL_MS: ['DASHSCOPE_POLL_INTERVAL_MS'],
    },
  },
  createAdapters: (options = {}) => [
    createBailianAdapter(all, options),
    createBailianPlanAdapter(all, options),
    createQwenPlanAdapter(all, options),
  ],
  mcp: { tools: bailianTools },
})
