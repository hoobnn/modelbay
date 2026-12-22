import type { AssetRef } from './assets'

/**
 * 参考素材在最终提示词里的编号写法。
 *
 * 生图提示词写「图N」，
 * MiniMax 视频写「图片N / 视频N / 音频N」，
 * 方舟 Seedance 写「@图片N / @视频N / @音频N」，
 * 百炼万相 3.0 写「图N / 视频N / 音频N」（官方示例不带 @），
 * 百炼 HappyHorse 参考生视频写「[Image N]」（只收参考图），
 * 百炼转售的可灵写「<<<image_N>>> / <<<video_N>>>」，
 * 其余视频写「@imageN」。
 * 编号从 1 开始，图片、视频、音频各自按实际送入模型的顺序排列。
 * 写法里不带「参考」二字：编辑、延长任务的官方要求是写「视频1」而不是「参考视频1」。
 */
export type ReferenceLabelStyle =
  | 'image'
  | 'minimax-video'
  | 'ark-video'
  | 'bailian-video'
  | 'happyhorse-video'
  | 'kling-video'
  | 'video'
export type ReferenceMediaKind = 'image' | 'video' | 'audio'

/** 百炼上由模型 ID 决定写法的系列；其余按平台的默认写法。 */
export function resaleLabelStyle(model: string | undefined): ReferenceLabelStyle | undefined {
  if (model?.startsWith('happyhorse-')) return 'happyhorse-video'
  if (model?.startsWith('kling/')) return 'kling-video'
  if (model?.startsWith('pixverse/')) return 'video'
  if (model?.startsWith('MiniMax/')) return 'minimax-video'
  if (model?.startsWith('vidu/')) return 'bailian-video'
  return undefined
}

/** 按模型能力与厂商决定编号写法；非参考模式不编号。同一平台写法因模型而异时传 model。 */
export function referenceLabelStyle(
  capability: string | undefined,
  provider: string | undefined,
  model?: string,
): ReferenceLabelStyle {
  if (capability === 'image.generate') return 'image'
  if (
    provider === 'aliyun/bailian' ||
    provider === 'aliyun/bailian-plan' ||
    provider === 'aliyun/qwen-plan'
  )
    return resaleLabelStyle(model) ?? 'bailian-video'
  if (provider === 'minimax/api') return 'minimax-video'
  if (provider === 'volc/ark' || provider === 'volc/ark-plan') return 'ark-video'
  return 'video'
}

/** 第 index 张参考图在提示词正文里的编号（index 从 1 开始）。 */
export function referenceLabel(style: ReferenceLabelStyle, index: number): string {
  if (style === 'image') return `图${index}`
  if (style === 'minimax-video') return `图片${index}`
  if (style === 'ark-video') return `@图片${index}`
  if (style === 'bailian-video') return `图${index}`
  if (style === 'happyhorse-video') return `[Image ${index}]`
  if (style === 'kling-video') return `<<<image_${index}>>>`
  return `@image${index}`
}

/** 同类参考媒体的第 index 份在正文里的编号；视频 / 音频使用平台既有 token 约定。 */
export function referenceMediaLabel(
  style: ReferenceLabelStyle,
  kind: ReferenceMediaKind,
  index: number,
): string {
  if (kind === 'image') return referenceLabel(style, index)
  const name = kind === 'video' ? '视频' : '音频'
  if (style === 'minimax-video' || style === 'bailian-video') return `${name}${index}`
  if (style === 'ark-video') return `@${name}${index}`
  if (style === 'kling-video') return `<<<${kind}_${index}>>>`
  return `@${kind}${index}`
}

/** 图片、视频、音频分别编号。重复素材仍占用序号，查找时返回首次出现的位置。 */
export function referenceMediaNumbering(style: ReferenceLabelStyle, values: readonly AssetRef[]) {
  const indexes: Record<ReferenceMediaKind, Map<string, number>> = {
    image: new Map(),
    video: new Map(),
    audio: new Map(),
  }
  const counts: Record<ReferenceMediaKind, number> = { image: 0, video: 0, audio: 0 }
  for (const { kind, assetId } of values) {
    if ((kind !== 'image' && kind !== 'video' && kind !== 'audio') || !assetId) continue
    counts[kind]++
    if (!indexes[kind].has(assetId)) indexes[kind].set(assetId, counts[kind])
  }
  return {
    index: (kind: ReferenceMediaKind, assetId: string) => indexes[kind].get(assetId),
    label: (kind: ReferenceMediaKind, assetId: string) => {
      const index = indexes[kind].get(assetId)
      return index === undefined ? undefined : referenceMediaLabel(style, kind, index)
    },
  }
}

/** Look up image numbers and prompt labels in model input order. */
export function referenceNumbering(style: ReferenceLabelStyle, images: readonly AssetRef[]) {
  const numbering = referenceMediaNumbering(style, images)
  return {
    index: (assetId: string) => numbering.index('image', assetId),
    label: (assetId: string) => numbering.label('image', assetId),
  }
}
