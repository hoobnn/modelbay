import type { ModelInfo } from './provider'
import { parseModelRef } from './ids'
import {
  referenceMediaLabel,
  resaleLabelStyle,
  type ReferenceLabelStyle,
  type ReferenceMediaKind,
} from './reference-tokens'

const KINDS = {
  image: 'image',
  video: 'video',
  audio: 'audio',
  图片: 'image',
  视频: 'video',
  音频: 'audio',
} as const
export type ReferenceKind = ReferenceMediaKind

/** 三类素材各自从 1 编号；邮件、转义 @ 和普通元素引用不参与。 */
export function videoReferenceTokens(text: string) {
  return [
    ...text.matchAll(/@(image|video|audio|图片|视频|音频)([1-9]\d*)(?![a-zA-Z0-9_])/g),
  ].flatMap((m) => {
    if (/[a-zA-Z0-9._%+@-]/.test(text[m.index - 1] ?? '')) return []
    let slashes = 0
    for (let i = m.index - 1; i >= 0 && text[i] === '\\'; i--) slashes++
    return slashes % 2
      ? []
      : [
          {
            start: m.index,
            end: m.index + m[0].length,
            kind: KINDS[m[1] as keyof typeof KINDS],
            index: Number(m[2]),
          },
        ]
  })
}

export function videoReferenceProblem(
  prompt: string,
  counts: Record<ReferenceKind, number>,
  style: ReferenceLabelStyle = 'video',
) {
  for (const token of videoReferenceTokens(prompt))
    if (token.index > counts[token.kind]) {
      const kind = { image: '图片', video: '视频', audio: '音频' }[token.kind]
      const unit = token.kind === 'image' ? '张' : '段'
      return `引用 ${referenceMediaLabel(style, token.kind, token.index)} 超出当前${kind}数量（${counts[token.kind]} ${unit}）`
    }
  return null
}

const PROMPT_STYLES = {
  ark: 'ark-video',
  minimax: 'minimax-video',
  bailian: 'bailian-video',
  happyhorse: 'happyhorse-video',
  kling: 'kling-video',
  pixverse: 'video',
} as const

/** 将提示词中的媒体编号转换成目标平台要求的格式，保留原始输入。 */
export function videoReferencePrompt(prompt: string, platform: keyof typeof PROMPT_STYLES) {
  const style = PROMPT_STYLES[platform]
  let text = prompt
  for (const token of videoReferenceTokens(prompt).reverse())
    text =
      text.slice(0, token.start) +
      referenceMediaLabel(style, token.kind, token.index) +
      text.slice(token.end)
  return text
}

const VIDEO_MODE_LABELS: Record<string, string> = {
  text: '文生视频',
  image: '图生视频',
  lastFrame: '仅尾帧',
  frames: '首尾帧',
  reference: '多模态参考',
}

function videoLabelStyle(modelId: string): ReferenceLabelStyle {
  if (modelId.startsWith('MiniMax-H3')) return 'minimax-video'
  if (modelId.startsWith('doubao-seedance-')) return 'ark-video'
  if (/^(?:wan3\.0-video|happywan)(?:-|$)/.test(modelId)) return 'bailian-video'
  return resaleLabelStyle(modelId) ?? 'video'
}

function videoExtra(params: Record<string, unknown>): Record<string, unknown> {
  const extra = params.extra
  return extra && typeof extra === 'object' && !Array.isArray(extra)
    ? (extra as Record<string, unknown>)
    : {}
}

/** Validate video parameters before loading media. Provider options come from input.extra. */
export function videoModelProblem(
  model: ModelInfo,
  params: Record<string, unknown>,
  counts: Record<ReferenceKind, number>,
  prompt: string,
  options: { deferReferenceCounts?: boolean } = {},
) {
  const mode = params.mode ?? 'text'
  if (model.limits?.videoModes && !model.limits.videoModes.some((m) => m === mode))
    return `${model.title} 不支持「${VIDEO_MODE_LABELS[String(mode)] ?? String(mode)}」模式，请更换模式或模型`
  const extra = videoExtra(params)
  // Seedance 2.5 的草稿模式只支持 480p 输出：Agent / 批量路径不经前端，这里按同一规则预检
  if (
    model.id.startsWith('doubao-seedance-2-5-') &&
    extra.draft === true &&
    String(params.resolution ?? '') !== '480p'
  )
    return `草稿模式只支持 480p，当前是 ${params.resolution ? String(params.resolution) : '默认分辨率'}`
  const refs = mode === 'reference'
  const total = counts.image + counts.video + counts.audio
  const media = model.limits?.referenceMedia
  if (
    !options.deferReferenceCounts &&
    refs &&
    media?.audioOnly === false &&
    counts.audio &&
    !counts.image &&
    !counts.video
  )
    return '当前模型的音频参考需要搭配图片或视频'
  const problem = videoReferenceProblem(
    prompt,
    refs ? counts : { image: 0, video: 0, audio: 0 },
    videoLabelStyle(model.id),
  )
  if (problem && !options.deferReferenceCounts) return problem
  if (
    /^(?:MiniMax\/)?MiniMax-H3/.test(model.id) &&
    params.aspectRatio === 'auto' &&
    (mode === 'text' || (refs && model.id === 'MiniMax-H3-Lite'))
  )
    return '文生视频和 H3-Lite 参考模式需要选择具体画幅'
  if (
    (mode === 'text' ||
      total > 0 ||
      model.limits?.optionalVideoPrompt !== undefined ||
      model.id.startsWith('MiniMax-H3')) &&
    !prompt.trim() &&
    !(model.limits?.optionalVideoPrompt && total && mode !== 'text')
  )
    return '视频提示词为空'
  // 输出格式：只有声明的模型能选（如 MOV 仅部分 Seedance 版本支持）
  const formats = model.limits?.outputFormats
  const format = extra.output_format
  if (formats && typeof format === 'string' && !formats.includes(format))
    return `${model.title} 不支持 ${format} 输出，请改用 ${formats.join(' 或 ')}`
  const task = extra.omni_reference_task_type ?? extra.reference_task_type
  if (task && task !== 'auto' && !refs) return '参考任务类型需要使用多模态参考模式'
  if (extra.reference_task_type === 'extend' && (counts.image || counts.audio))
    return '视频延长只能使用参考视频'
  if (['edit', 'extend'].includes(String(task)) && !counts.video)
    return '编辑或延长任务需要参考视频'
  return null
}

/** Return the duration and aspect ratio controlled by the selected video task. */
export function videoTaskOverrides(params: Record<string, unknown>): {
  duration?: number
  aspectRatio?: string
} {
  const ref = String(params.model ?? '')
  const id = parseModelRef(ref)?.model ?? ref
  const mode = String(params.mode)
  if (/^(?:MiniMax\/)?MiniMax-H3/.test(id) && ['image', 'lastFrame', 'frames'].includes(mode))
    return { aspectRatio: 'auto' }

  const seedance = /^doubao-seedance-2[-.]/.test(id)
  if (!seedance && !/^(?:wan3\.0-video|happywan)(?:-prime)?$/.test(id)) return {}
  const extra = videoExtra(params)
  const task = seedance ? extra.omni_reference_task_type : extra.reference_task_type
  const followsFrame =
    /^doubao-seedance-2[-.][56](?:-|$)/.test(id) && (mode === 'image' || mode === 'frames')
  return {
    ...(extra.adaptive_duration === true || task === 'edit' ? { duration: -1 } : {}),
    ...(task === 'edit' || task === 'extend' || followsFrame ? { aspectRatio: 'auto' } : {}),
  }
}
