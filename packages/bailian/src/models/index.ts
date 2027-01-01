import type { ModelDeclaration } from '@modelbay/core'
import qwen38Max from './qwen3-8-max'
import qwen4Max from './qwen4-max'
import qwen4_35bA3b from './qwen4-35b-a3b'
import qwen4MaxPreview from './qwen4-max-preview'
import qwen37Plus from './qwen3-7-plus'
import qwen38Flash from './qwen3-8-flash'
import qwenImage35 from './qwen-image-3-5'
import qwenImage30Pro from './qwen-image-3-0-pro'
import qwenImage30 from './qwen-image-3-0'
import wan27ImagePro from './wan2-7-image-pro'
import wan27Image from './wan2-7-image'
import wanx21Imageedit from './wanx2-1-imageedit'
import wan30Video from './wan3-0-video'
import wan30VideoPrime from './wan3-0-video-prime'
import happyhorse11T2v from './happyhorse-1-1-t2v'
import happyhorse11I2v from './happyhorse-1-1-i2v'
import happyhorse11R2v from './happyhorse-1-1-r2v'
import qwen3TtsFlash from './qwen3-tts-flash'
import qwen3TtsInstructFlash from './qwen3-tts-instruct-flash'
import cosyvoiceV2 from './cosyvoice-v2'
import cosyvoiceV35Flash from './cosyvoice-v3-5-flash'
import cosyvoiceV35Plus from './cosyvoice-v3-5-plus'
import cosyvoiceV3Flash from './cosyvoice-v3-flash'
import cosyvoiceV3Plus from './cosyvoice-v3-plus'
import happyhorse10VideoEdit from './happyhorse-1-0-video-edit'
import qwenAudio30TtsFlash from './qwen-audio-3-0-tts-flash'
import qwenAudio30TtsPlus from './qwen-audio-3-0-tts-plus'
import qwenAudio4Tts from './qwen-audio-4-tts'
import qwenAudio31TtsFlash from './qwen-audio-3-1-tts-flash'
import qwenAudio31TtsPlus from './qwen-audio-3-1-tts-plus'
import qwen37TextRerank from './qwen3-7-text-rerank'
import qwen3VlRerank from './qwen3-vl-rerank'
import qwen3AsrFlash from './qwen3-asr-flash'
import qwenAudio4Asr from './qwen-audio-4-asr'
import qwenAudio31AsrFlash from './qwen-audio-3-1-asr-flash'
import qwenAudio31Understanding from './qwen-audio-3-1-understanding'
import qwenAudio31AsrFlashFiletrans from './qwen-audio-3-1-asr-flash-filetrans'
import qwenAudio31TtsNext from './qwen-audio-3-1-tts-next'
import happyshrimp20 from './happyshrimp-2-0'
import qwen3VlEmbedding from './qwen3-vl-embedding'
import textEmbeddingV4 from './text-embedding-v4'
import qwen37TextEmbedding from './qwen3-7-text-embedding'
import qwen37TextEmbeddingFlash from './qwen3-7-text-embedding-flash'
import wan22S2v from './wan2-2-s2v'
import zImageTurbo from './z-image-turbo'
import deepseekV4Pro from './deepseek-v4-pro'
import deepseekV41Flash from './deepseek-v4-1-flash'
import deepseekV41Flash1017 from './deepseek-v4-1-flash-1017'
import deepseekV41Flash1214 from './deepseek-v4-1-flash-1214'
import kimiK3 from './kimi-k3'
import kimiK31Pro from './kimi-k3-1-pro'
import glm54 from './glm-5-4'
import zhipuGlm54 from './glm-5-4-by-zhipu'
import glm53 from './glm-5-3'
import minimaxM4 from './minimax-m4'
import minimaxM31Flash from './minimax-m3-1-flash'
import mimoV26ProUltraspeed from './mimo-v2-6-pro-ultraspeed'
import step5 from './step-5'
import ling31Flash from './ling-3-1-flash-by-antdigital'
import step5Preview from './step-5-preview'
import minimaxSpeech28Hd from './minimax-speech-2-8-hd'
import minimaxSpeech28Turbo from './minimax-speech-2-8-turbo'
import minimaxSpeech02Hd from './minimax-speech-02-hd'
import minimaxSpeech02Turbo from './minimax-speech-02-turbo'

import qwen37Max from './qwen3-7-max'
import qwen36Flash from './qwen3-6-flash'
import qwen36Plus from './qwen3-6-plus'
import glm52 from './glm-5-2'
import glm51 from './glm-5-1'
import glm5 from './glm-5'
import kimiK27Code from './kimi-k2-7-code'
import kimiK26 from './kimi-k2-6'
import kimiK25 from './kimi-k2-5'
import minimaxM25 from './minimax-m2-5'
import deepseekV4Flash0731 from './deepseek-v4-flash-0731'
import deepseekV4Pro0813 from './deepseek-v4-pro-0813'
import auto from './auto'
import decisionModel from './decision-model'
import qwenAudio30RealtimePlus from './qwen-audio-3-0-realtime-plus'
import qwenAudio30AsrFlash from './qwen-audio-3-0-asr-flash'
import happywan from './happywan'
import happywanPrime from './happywan-prime'
import qwenImage20 from './qwen-image-2-0'
import qwenImage20Pro from './qwen-image-2-0-pro'
import klingV45PreviewVideoGeneration from './kling-v4-5-preview-video-generation'
import klingV4FlashVideoGeneration from './kling-v4-flash-video-generation'
import klingV4FlashOmniReferenceVideoGeneration from './kling-v4-flash-omni-reference-video-generation'
import klingV4VideoGeneration from './kling-v4-video-generation'
import klingV4OmniReferenceVideoGeneration from './kling-v4-omni-reference-video-generation'
import klingV3TurboVideoGeneration from './kling-v3-turbo-video-generation'
import klingV4ImageGeneration from './kling-v4-image-generation'
import klingV4LongImageGeneration from './kling-v4-long-image-generation'
import pixverseV7T2v from './pixverse-v7-t2v'
import pixverseV7It2v from './pixverse-v7-it2v'
import pixverseV7R2v from './pixverse-v7-r2v'
import pixverseC1T2v from './pixverse-c1-t2v'
import pixverseC1It2v from './pixverse-c1-it2v'
import pixverseC1Kf2v from './pixverse-c1-kf2v'
import pixverseC1R2v from './pixverse-c1-r2v'
import pixverseV6Kf2v from './pixverse-v6-kf2v'
import viduq3ProText2video from './viduq3-pro-text2video'
import viduq3ProImg2video from './viduq3-pro-img2video'
import viduq3ProStartEnd2video from './viduq3-pro-start-end2video'
import viduq3TurboText2video from './viduq3-turbo-text2video'
import viduq3TurboImg2video from './viduq3-turbo-img2video'
import viduq3TurboStartEnd2video from './viduq3-turbo-start-end2video'
import viduq3ProFastImg2video from './viduq3-pro-fast-img2video'
import viduq4PreviewImg2video from './viduq4-preview-img2video'
import viduq4PreviewReference2video from './viduq4-preview-reference2video'
import viduq3AdReference2video from './viduq3-ad-reference2video'
import viduq3DramaReference2video from './viduq3-drama-reference2video'
import viduq3MixReference2video from './viduq3-mix-reference2video'
import viduq3Reference2video from './viduq3-reference2video'
import viduq3TurboReference2video from './viduq3-turbo-reference2video'
import viduImageReference2image from './vidu-image-reference2image'
import viduImageProReference2image from './vidu-image-pro-reference2image'
import viduImageLiteReference2image from './vidu-image-lite-reference2image'
import viduq31FastReference2image from './viduq3-1-fast-reference2image'
import viduI25FosReference2image from './vidu-i2-5-fos-reference2image'
import viduI25SolisReference2image from './vidu-i2-5-solis-reference2image'
import minimaxH3 from './minimax-h3'

export const all: ModelDeclaration[] = [
  qwen38Max,
  qwen4Max,
  qwen4_35bA3b,
  qwen4MaxPreview,
  qwen37Plus,
  qwen38Flash,
  qwenImage35,
  qwenImage30Pro,
  qwenImage30,
  wan27ImagePro,
  wan27Image,
  wanx21Imageedit,
  wan30Video,
  wan30VideoPrime,
  happyhorse11T2v,
  happyhorse11I2v,
  happyhorse11R2v,
  qwen3TtsFlash,
  qwen3TtsInstructFlash,
  cosyvoiceV2,
  cosyvoiceV35Flash,
  cosyvoiceV35Plus,
  cosyvoiceV3Flash,
  cosyvoiceV3Plus,
  happyhorse10VideoEdit,
  qwenAudio30TtsFlash,
  qwenAudio30TtsPlus,
  qwenAudio4Tts,
  qwenAudio31TtsFlash,
  qwenAudio31TtsPlus,
  qwenAudio31TtsNext,
  happyshrimp20,
  qwen37TextRerank,
  qwen3VlRerank,
  qwen3AsrFlash,
  qwenAudio4Asr,
  qwenAudio31AsrFlash,
  qwenAudio31Understanding,
  qwenAudio31AsrFlashFiletrans,
  qwen3VlEmbedding,
  textEmbeddingV4,
  qwen37TextEmbedding,
  qwen37TextEmbeddingFlash,
  wan22S2v,
  zImageTurbo,
  deepseekV4Pro,
  deepseekV41Flash,
  deepseekV41Flash1214,
  deepseekV41Flash1017,
  kimiK3,
  kimiK31Pro,
  glm54,
  zhipuGlm54,
  glm53,
  minimaxM4,
  minimaxM31Flash,
  mimoV26ProUltraspeed,
  step5,
  ling31Flash,
  step5Preview,
  qwen37Max,
  qwen36Flash,
  qwen36Plus,
  glm52,
  glm51,
  glm5,
  kimiK27Code,
  kimiK26,
  kimiK25,
  minimaxM25,
  deepseekV4Flash0731,
  deepseekV4Pro0813,
  auto,
  decisionModel,
  qwenAudio30RealtimePlus,
  qwenAudio30AsrFlash,
  happywan,
  happywanPrime,
  qwenImage20,
  qwenImage20Pro,
  minimaxSpeech28Hd,
  minimaxSpeech28Turbo,
  minimaxSpeech02Hd,
  minimaxSpeech02Turbo,
  // 转售的第三方图片、视频模型
  klingV45PreviewVideoGeneration,
  klingV4VideoGeneration,
  klingV4OmniReferenceVideoGeneration,
  klingV4FlashVideoGeneration,
  klingV4FlashOmniReferenceVideoGeneration,
  klingV3TurboVideoGeneration,
  klingV4ImageGeneration,
  klingV4LongImageGeneration,
  pixverseV7T2v,
  pixverseV7It2v,
  pixverseV7R2v,
  pixverseC1T2v,
  pixverseC1It2v,
  pixverseC1Kf2v,
  pixverseC1R2v,
  pixverseV6Kf2v,
  viduq3ProText2video,
  viduq3ProImg2video,
  viduq3ProStartEnd2video,
  viduq3TurboText2video,
  viduq3TurboImg2video,
  viduq3TurboStartEnd2video,
  viduq3ProFastImg2video,
  viduq4PreviewImg2video,
  viduq4PreviewReference2video,
  viduq3AdReference2video,
  viduq3DramaReference2video,
  viduq3MixReference2video,
  viduq3Reference2video,
  viduq3TurboReference2video,
  viduImageReference2image,
  viduImageProReference2image,
  viduImageLiteReference2image,
  viduq31FastReference2image,
  viduI25FosReference2image,
  viduI25SolisReference2image,
  minimaxH3,
]
