import type { ModelDeclaration } from '@modelbay/core'

/**
 * Qwen-Audio-TTS 3.1 Flash
 *
 * 官方推荐的实时交互模型：语音助手、实时对话、智能客服。支持系统音色、声音复刻、声音设计、自然语言指令与情感富语言标签。
 * 来源：https://help.aliyun.com/zh/model-studio/tts-model（2026-11-05 核对）
 */
export default {
  canonicalId: 'aliyun/qwen-audio-3.1-tts-flash',
  id: 'qwen-audio-3.1-tts-flash',
  title: 'Qwen-Audio-TTS 3.1 Flash',
  description:
    '官方推荐的实时交互模型：语音助手、实时对话、智能客服。支持系统音色、声音复刻、声音设计、自然语言指令与情感富语言标签。',
  capabilities: ['audio.speech'],
  limits: {
    instruction: true,
    speed: {
      min: 0.5,
      max: 2,
    },
    speech: {
      voiceClone: true,
      voiceDesign: true,
      cloneLanguages: [
        'zh',
        'en',
        'fr',
        'de',
        'ja',
        'ko',
        'ru',
        'pt',
        'th',
        'id',
        'vi',
        'it',
        'es',
        'ms',
        'fil',
        'ar',
      ],
      clonePreprocess: true,
      otherLanguage: true,
      defaultVoice: 'longanhuan_v3.1',
    },
  },
  // 音色列表「多语种与方言音色」「精品中文音色」：https://help.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list（2026-12-22 核对）
  // 英文、小语种和童声音色不登记：预置音色没有语言和童声字段，按性别挑选会误配；仍可直接传音色 ID
  voices: [
    { id: 'longanhuan_v3.1', title: '龙安欢', gender: 'female' },
    { id: 'longanlingxin_v3.1', title: '龙安灵心', gender: 'female' },
    { id: 'longanfengyue_v3.1', title: '龙安风悦', gender: 'female' },
    { id: 'xunanchuan_v3.1', title: '许南川', gender: 'male' },
    { id: 'yuxiaoyun_v3.1', title: '于小云', gender: 'female' },
    { id: 'qiaoxiaojiao_v3.1', title: '乔小娇', gender: 'female' },
    { id: 'xiaxiaochen_v3.1', title: '夏小晨', gender: 'female' },
    { id: 'anmingyuan_v3.1', title: '安明远', gender: 'male' },
    { id: 'wenhuaiqing_v3.1', title: '温怀清', gender: 'female' },
    { id: 'anxiaolan_v3.1', title: '安小岚', gender: 'female' },
    { id: 'xieshurou_v3.1', title: '谢舒柔', gender: 'female' },
    { id: 'baiqinglan_v3.1', title: '白清岚', gender: 'female' },
    { id: 'xuyuyuan_v3.1', title: '许玉远', gender: 'female', age: 'mature' },
    { id: 'anruorou_v3.1', title: '安若柔', gender: 'female' },
    { id: 'wenhuaizhi_v3.1', title: '闻怀之', gender: 'female', age: 'mature' },
    { id: 'xiaoxingzhi_v3.1', title: '萧行之', gender: 'female' },
    { id: 'guyunshu_v3.1', title: '顾云舒', gender: 'female', age: 'mature' },
    { id: 'huozhuoshi_v3.1', title: '霍拙石', gender: 'male' },
    { id: 'yeqinghe_v3.1', title: '叶清禾', gender: 'female' },
    { id: 'yunhuanhuan_v3.1', title: '云欢欢', gender: 'female' },
    { id: 'xuxiaoqiao_v3.1', title: '徐小俏', gender: 'female' },
    { id: 'baianran_v3.1', title: '白安然', gender: 'female' },
    { id: 'xuyanchu_v3.1', title: '许言初', gender: 'female' },
    { id: 'yezhiqing_v3.1', title: '叶知晴', gender: 'female' },
    { id: 'andi_v3.1', title: '安迪', gender: 'male' },
    { id: 'anyuqing_v3.1', title: '安语晴', gender: 'female' },
    { id: 'linxiaoling_v3.1', title: '林小灵', gender: 'female' },
    { id: 'longfeifei_v3.1', title: '龙菲菲', gender: 'female' },
    { id: 'longjing_v3.1', title: '龙婧', gender: 'female' },
    { id: 'longqiang_v3.1', title: '龙嫱', gender: 'female' },
    { id: 'longyan_v3.1', title: '龙颜', gender: 'female' },
    { id: 'longxiaobai_v3.1', title: '龙小白', gender: 'female' },
    { id: 'longyue_v3.1', title: '龙悦', gender: 'female' },
    { id: 'longcheng_v3.1', title: '龙橙', gender: 'male' },
    { id: 'longlaotie_v3.1', title: '龙老铁', gender: 'male' },
    { id: 'longshao_v3.1', title: '龙邵', gender: 'male' },
    { id: 'longshu_v3.1', title: '龙书', gender: 'male' },
    { id: 'longze_v3.1', title: '龙泽', gender: 'male' },
    { id: 'longhao_v3.1', title: '龙浩', gender: 'male' },
    { id: 'longjin_v3.1', title: '龙津', gender: 'male' },
    { id: 'longnan_v3.1', title: '龙楠', gender: 'male' },
    { id: 'longshuo_v3.1', title: '龙硕', gender: 'male' },
    { id: 'longtian_v3.1', title: '龙天', gender: 'male' },
    { id: 'longxiaocheng_v3.1', title: '龙小诚', gender: 'male' },
    { id: 'loongbella_v3.1', title: 'Bella', gender: 'female' },
  ],
  channels: [
    {
      channel: 'bailian',
      id: 'qwen-audio-3.1-tts-flash',
      endpoint: '/api/v1/services/audio/tts/SpeechSynthesizer',
    },
  ],
  aliases: { official: [], short: [] },
  lifecycle: {
    status: 'active',
    source: {
      url: 'https://help.aliyun.com/zh/model-studio/tts-model',
      checkedAt: '2026-11-05',
    },
  },
  source: { url: 'https://help.aliyun.com/zh/model-studio/tts-model', checkedAt: '2026-11-05' },
  default: true,
} satisfies ModelDeclaration
