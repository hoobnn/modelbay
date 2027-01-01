import type { ModelDeclaration } from '@modelbay/core'

/**
 * Qwen-Audio-TTS 4
 *
 * 来源（2027-01-01 核对）：
 * - https://help.aliyun.com/zh/model-studio/qwen-audio-tts-http-api：speaker_timbre、speaker_prosody、speech_mode、
 *   duration「仅适用于 qwen-audio-4-tts」，都放在 input 中；rate「取值范围 [0.5, 2.0]」
 * - https://help.aliyun.com/zh/model-studio/voice-design-user-guide：音色设计的支持模型不含本模型
 * - https://help.aliyun.com/zh/model-studio/voice-clone-design-http-api：复刻的 language_hints、enable_preprocess、
 *   max_prompt_audio_length 的适用模型不含本模型
 */
export default {
  canonicalId: 'aliyun/qwen-audio-4-tts',
  id: 'qwen-audio-4-tts',
  title: 'Qwen-Audio-TTS 4',
  description:
    '多语种配音、有声书和播客：可指定合成时长、组合两个复刻音色的音色与韵律；方言用 language_hints 指定。支持系统音色、声音复刻与自然语言指令，不支持声音设计。',
  capabilities: ['audio.speech'],
  limits: {
    instruction: true,
    speed: { min: 0.5, max: 2 },
    speech: { voiceClone: true, voiceDesign: false },
  },
  optionsSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      duration: {
        title: '目标时长（秒）',
        description: '建议为自然朗读时长的 0.5–2 倍；0 表示不指定',
        type: 'number',
        minimum: 0,
        maximum: 60,
      },
      speaker_timbre: {
        title: '音色来源',
        description: '提供声音特征的复刻音色 ID，不能与系统音色混用；voice 仍必填，建议与它一致',
        type: 'string',
      },
      speaker_prosody: {
        title: '韵律来源',
        description: '提供说话风格、语调和节奏的复刻音色 ID，不能与系统音色混用',
        type: 'string',
      },
      speech_mode: {
        title: '韵律模式',
        description: '官方默认 prosody；similarity 仅适用于复刻音色',
        labels: { prosody: '韵律美化', similarity: '相似度优先' },
        type: 'string',
        enum: ['prosody', 'similarity'],
      },
    },
  },
  // 音色列表「qwen-audio-4-tts」：https://help.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list（2027-01-01 核对）
  // 与 3.1 Flash 一致，英文和童声音色不登记，仍可直接传音色 ID
  voices: [
    { id: 'longanhuan_v4', title: '龙安欢', gender: 'female' },
    { id: 'longanlingxin_v4', title: '龙安灵心', gender: 'female' },
    { id: 'longanlingxi_v4', title: '龙安灵希', gender: 'female' },
    { id: 'longanfengyue_v4', title: '龙安风悦', gender: 'female' },
    { id: 'xunanchuan_v4', title: '许南川', gender: 'male' },
    { id: 'fangqingyue_v4', title: '方清越', gender: 'female' },
    { id: 'hanjinzhou_v4', title: '韩劲舟', gender: 'male' },
    { id: 'heyaochen_v4', title: '贺曜辰', gender: 'male' },
    { id: 'zhouzhiheng_v4', title: '周知衡', gender: 'male' },
    { id: 'chenganhe_v4', title: '程安和', gender: 'female' },
    { id: 'linyujia_v4', title: '林语嘉', gender: 'female' },
    { id: 'qiaoqingyou_v4', title: '乔晴悠', gender: 'female' },
    { id: 'suyuan_v4', title: '苏予安', gender: 'female' },
    { id: 'fangtinglan_v4', title: '方庭岚', gender: 'female' },
    { id: 'chenzhaoyang_v4', title: '陈昭阳', gender: 'male' },
    { id: 'liangmoheng_v4', title: '梁墨衡', gender: 'male' },
    { id: 'suhuaining_v4', title: '苏怀宁', gender: 'female' },
    { id: 'chengshuyan_v4', title: '程书晏', gender: 'male' },
    { id: 'xuyanchu_v4', title: '许言初', gender: 'female' },
    { id: 'wenhuaizhi_v4', title: '闻怀之', gender: 'female' },
    { id: 'huozhuoshi_v4', title: '霍拙石', gender: 'male' },
    { id: 'longxiaoxia_v4', title: '龙小夏', gender: 'female' },
    { id: 'yuxiaoyun_v4', title: '于小云', gender: 'female' },
    { id: 'anmingyuan_v4', title: '安明远', gender: 'male' },
    { id: 'longxiu_v4', title: '龙修', gender: 'male' },
  ],
  channels: [
    {
      channel: 'bailian',
      id: 'qwen-audio-4-tts',
      endpoint: '/api/v1/services/audio/tts/SpeechSynthesizer',
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: { url: 'https://help.aliyun.com/zh/model-studio/tts-model', checkedAt: '2027-01-01' },
  },
  source: {
    url: 'https://help.aliyun.com/zh/model-studio/qwen-audio-tts-http-api',
    checkedAt: '2027-01-01',
  },
} satisfies ModelDeclaration
