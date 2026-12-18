/**
 * `@modelbay/bailian` — Alibaba Bailian / DashScope adapter.
 *
 * Runtime-agnostic: only `ctx.fetch` / `ctx.secret` are used. Node-only image editing
 * lives in the optional `@modelbay/bailian/node` subpath.
 */
import type { PlatformAdapter } from '@modelbay/core'
import { createBailianAdapter } from './adapter'
import { all } from './models/index'

/** 本平台的全部模型声明。 */
export const models = all
export const bailianAdapter: PlatformAdapter = createBailianAdapter(all)

export { createBailianAdapter, defaultModel, NODE_ONLY_CAPABILITIES } from './adapter'
export type { ImageEditPreparer, ImageProcessPreparer } from './image-edit'
export { nativeOperationSchemas, BAILIAN_NATIVE_OPERATIONS } from './native'
export {
  DEFAULT_BASE_URL,
  API_KEY_NAMES,
  apiKey,
  apiKeySecrets,
  baseUrl,
  remoteError,
  retryableFor,
  withRetry,
  transportError,
  requestJson,
  readJson,
  readText,
  send,
  scrub,
  asJson,
  isJson,
} from './http'
export type { Json, Method, RequestOptions, TransportMessages } from './http'
export {
  SYNTH_PATH,
  QWEN_TTS_PATH,
  TTS_CHUNK,
  splitText,
  instructionLength,
  ttsModels,
  synthModelIds,
  instructionModelIds,
  defaultTtsModel,
  resolveTtsModel,
  defaultVoiceFor,
  ttsRequest,
  checkTts,
  parseTtsResponse,
  synthesizeQwenAudioTts,
  parseUsage,
  audioFile,
} from './tts'
export type {
  TtsOptions,
  TtsRequest,
  TtsResult,
  TtsModel,
  TtsProtocol,
  TtsModelRequest,
} from './tts'
export {
  asrModels,
  ASR_PATH,
  buildAsrRequest,
  parseAsrResponse,
  checkAsrModel,
  resolveAudio,
  transcribeAudio,
} from './asr'
export type { AsrModels, AsrOptions, AsrRequest, AsrResult } from './asr'
export {
  CUSTOMIZATION,
  ENROLLMENT,
  voiceTargets,
  VOICE_KINDS,
  CLONE_AUDIO_LIMIT,
  checkPrefix,
  checkCloneTarget,
  checkDesignTarget,
  cloneAudio,
  buildCloneRequest,
  buildDesignRequest,
  buildListVoicesRequest,
  buildGetVoiceRequest,
  parseVoiceResult,
  cloneVoice,
  designVoice,
  listVoices,
  getVoice,
} from './voice'
export type {
  CloneOptions,
  DesignOptions,
  ListVoicesOptions,
  VoiceResult,
  ListVoicesResult,
  VoiceTargets,
} from './voice'
export {
  RERANK_PATH,
  EMBED_TEXT_PATH,
  EMBED_MULTIMODAL_PATH,
  PORTRAIT_PATH,
  rerank,
  textEmbed,
  digitalHumanLipsync,
  editVideo,
  runBailianNative,
} from './native'
export { bailianPlatform } from './platform'
export {
  createBailianPlanAdapter,
  PLAN_API_KEY,
  PLAN_BASE_URL,
  PLAN_CHANNEL,
  createQwenPlanAdapter,
  QWEN_PLAN_API_KEY,
  QWEN_PLAN_BASE_URL,
  QWEN_PLAN_CHANNEL,
  type TokenPlanChannel,
} from './plan'
