import type { ModelDeclaration } from './declarations'

/**
 * 模型的研发厂商或系列，用于按名称查找；与「在哪个平台购买」无关。
 * 按规范 ID 识别，声明里不重复填写。先匹配的优先，转售模型因此归到原厂商。
 */
const VENDORS: ReadonlyArray<{ match: RegExp; name: string; aliases?: readonly string[] }> = [
  { match: /^kling\//, name: '可灵', aliases: ['Kling', '快手'] },
  { match: /^pixverse\//, name: 'PixVerse', aliases: ['拍我', '爱诗'] },
  { match: /^vidu\//, name: 'Vidu', aliases: ['生数'] },
  {
    match: /\/minimax|^minimax\/(?!deepseek)/i,
    name: 'MiniMax',
    aliases: ['海螺', 'Hailuo', '稀宇'],
  },
  { match: /deepseek/i, name: 'DeepSeek', aliases: ['深度求索'] },
  { match: /\/(?:zhipu-)?glm/i, name: '智谱', aliases: ['GLM', 'Zhipu', 'Z.ai'] },
  { match: /\/kimi/i, name: 'Kimi', aliases: ['月之暗面', 'Moonshot'] },
  { match: /\/step-/i, name: '阶跃星辰', aliases: ['StepFun'] },
  { match: /\/mimo/i, name: '小米 MiMo', aliases: ['Xiaomi'] },
  { match: /\/ling-/i, name: '蚂蚁百灵', aliases: ['Ling'] },
  { match: /\/happy(?:wan|horse)/i, name: '阿里 Happy 系列', aliases: ['HappyWan', 'HappyHorse'] },
  { match: /\/wanx?\d/i, name: '万相', aliases: ['Wan', '通义万相', '阿里'] },
  { match: /\/cosyvoice/i, name: 'CosyVoice', aliases: ['阿里'] },
  { match: /\/qwen/i, name: '千问', aliases: ['Qwen', '通义', '阿里'] },
  { match: /^aliyun\//, name: '阿里云', aliases: ['Alibaba', '百炼'] },
  {
    match: /^(?:volc|doubao)\//,
    name: '豆包',
    aliases: ['Doubao', 'Seed', '字节', '火山', '即梦'],
  },
  { match: /^openai\//, name: 'OpenAI', aliases: ['GPT', 'ChatGPT'] },
]

export interface ModelVendor {
  name: string
  aliases: readonly string[]
}

/** 识别不出时用规范 ID 的厂商前缀。 */
export function modelVendor(model: Pick<ModelDeclaration, 'canonicalId'>): ModelVendor {
  const found = VENDORS.find((vendor) => vendor.match.test(model.canonicalId))
  return found
    ? { name: found.name, aliases: found.aliases ?? [] }
    : { name: model.canonicalId.split('/')[0]!, aliases: [] }
}
