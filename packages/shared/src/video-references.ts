/**
 * 多模态参考素材的读取、校验与编码：数量、格式、尺寸、时长、编码都按
 * `limits.media` 的声明（缺省用平台默认）检查，与宿主运行前检查同一份规则。
 * ark 平台的参考视频走 `uploadVideo` 注入点（TOS / S3 兼容存储），其余编码成 data URL。
 */
import {
  ProviderError,
  toBase64,
  type AdapterContext,
  type AssetRef,
  type LoadedFile,
  type MediaBatchCheck,
  type MediaRequirements,
  mediaBatchProblems,
  mediaRequirementOf,
  mediaRequirementProblems,
} from '@modelbay/core'

/** 平台按 data URL 的子类型认格式（只认 wav / mp3），MP3 的标准 MIME audio/mpeg 会被当成 .mpeg */
const AUDIO_FORMAT: Record<string, string> = {
  'audio/x-wav': 'audio/wav',
  'audio/mpeg': 'audio/mp3',
}

/** 素材类别的称呼；文案里要能看出是哪种素材 */
const LABELS = { image: '参考图片', video: '参考视频', audio: '参考音频' } as const

/**
 * 平台默认的参考素材要求。模型在 `limits.media` 里声明了要求时以模型声明为准，
 * 声明与这里的默认值是同一份规则的两种来源，运行期与运行前检查读的都是它。
 * 未声明平台的通用用法不做编码检查：那时拿不到可靠的编码信息。
 */
const platformRequirements = (platform: 'minimax' | 'ark' | undefined): MediaRequirements => {
  const ark = platform === 'ark'
  return {
    image: {
      mime: ark
        ? [
            'image/jpeg',
            'image/png',
            'image/webp',
            'image/bmp',
            'image/tiff',
            'image/gif',
            'image/heic',
            'image/heif',
          ]
        : ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
      maxMB: 30,
      ...(ark ? { maxMBExclusive: true } : {}),
      minEdge: ark ? 300 : 256,
      maxEdge: ark ? 6000 : 5760,
      minRatio: 0.4,
      maxRatio: 2.5,
    },
    video: {
      mime: ['video/mp4', 'video/quicktime'],
      maxMB: ark ? 200 : 50,
      minEdge: ark ? 300 : 256,
      maxEdge: ark ? 6000 : 5760,
      minRatio: 0.4,
      maxRatio: 2.5,
      ...(ark ? { minPixels: 407696, maxPixels: 8295044 } : {}),
      minDuration: 2,
      maxDuration: 15,
      totalDurationMax: 15,
      ...(platform
        ? {
            videoCodecs: ['h264', 'hevc'],
            minFrameRate: ark ? 24 : 23.976,
            maxFrameRate: 60,
            audioCodecs: ['aac', 'mp3'],
            ...(ark ? { pcmAudioMimes: ['video/quicktime'] } : {}),
          }
        : {}),
    },
    audio: {
      mime: ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3'],
      maxMB: 15,
      minDuration: 2,
      maxDuration: 15,
      totalDurationMax: 15,
    },
  }
}

/** 本地参考素材经由宿主读取与编码，不暴露本地路径或密钥 URL。 */
export async function videoReferenceSources(
  refs: AssetRef[],
  ctx: Pick<AdapterContext, 'files'>,
  limits: {
    image: number
    video: number
    audio: number
    allowAudioOnly?: boolean
    platform?: 'minimax' | 'ark'
    /** 模型声明的素材要求；缺省时用平台默认 */
    requirements?: MediaRequirements
    /** 模型显示名，文案里要说清是哪个模型的要求 */
    title?: string
    /** 参考视频按哪种任务模式检查（如编辑参考视频的最短时长） */
    videoTask?: string
    /**
     * 缺媒体元数据（宽高、时长、编码）时是否拒绝；缺省 true。
     * 宿主只给了 `assets`（MCP / CLI，读不到元数据）时传 false，能读到的项仍照常检查
     */
    strict?: boolean
    uploadVideo?: (ref: AssetRef, file: LoadedFile) => Promise<string>
  },
) {
  const ark = limits.platform === 'ark'
  const counts = { image: 0, video: 0, audio: 0 }
  for (const ref of refs) {
    if (ark && ref.kind === 'video' && !limits.uploadVideo)
      throw new ProviderError(
        'invalid_input',
        '火山方舟本地视频参考需要配置视频参考存储（TOS 或 S3 兼容）',
      )
    if (!Object.hasOwn(counts, ref.kind))
      throw new ProviderError('invalid_input', '不支持这种参考素材')
    const kind = ref.kind as keyof typeof counts
    if (++counts[kind] > limits[kind])
      throw new ProviderError(
        'invalid_input',
        `参考${kind === 'video' ? '视频' : kind === 'audio' ? '音频' : '图片'}数量超过上限 ${limits[kind]}`,
      )
  }
  if (counts.audio && !counts.image && !counts.video && !limits.allowAudioOnly)
    throw new ProviderError('invalid_input', '当前模型的音频参考需要搭配图片或视频')
  if (!ctx.files) throw new ProviderError('invalid_input', '需要宿主注入 files 才能读取参考素材')
  const requirements = limits.requirements ?? platformRequirements(limits.platform)
  const title = limits.title ?? '当前模型'
  const totals = { video: 0, audio: 0 }
  const durations: Record<'video' | 'audio', MediaBatchCheck['samples']> = { video: [], audio: [] }
  const content: Array<{ kind: 'image' | 'audio' | 'video'; url: string }> = []
  const uploads: Array<{ index: number; ref: AssetRef; file: LoadedFile }> = []
  let bytes = 0
  for (const ref of refs) {
    const file = await ctx.files.read(ref)
    const kind = ref.kind as keyof typeof counts
    const label = LABELS[kind]
    if (!file.data.length) throw new ProviderError('invalid_input', `${label}不能是空文件`)
    // 与宿主运行前检查同一份声明：格式、大小、尺寸、时长、编码都在这里判。
    const requirement = mediaRequirementOf(requirements, kind, limits.videoTask)
    const problems = mediaRequirementProblems(
      requirement,
      {
        mime: file.mime,
        size: file.data.length,
        width: file.width,
        height: file.height,
        duration: file.duration,
        videoCodec: file.videoCodec,
        frameRate: file.frameRate,
        audioCodecs: file.audioCodecs,
      },
      { title, label, strict: limits.strict ?? true },
    )
    if (problems.length) throw new ProviderError('invalid_input', problems[0]!)
    if (kind !== 'image') {
      // 总时长一旦越界就停止读文件，不必等到最后一段。
      totals[kind] += file.duration ?? 0
      if (
        requirement?.totalDurationMax !== undefined &&
        totals[kind] > requirement.totalDurationMax
      )
        throw new ProviderError(
          'invalid_input',
          `${label}总时长 ${totals[kind]} 秒，超过 ${title} 的 ${requirement.totalDurationMax} 秒上限，请缩短素材`,
        )
    }
    if (kind !== 'image' && requirement?.minDurationForOne !== undefined) {
      // 只有读完同类素材后，才能判断是否存在满足任务要求的片段。
      const samples = durations[kind]
      samples.push({ sample: { duration: file.duration } })
      if (samples.length === counts[kind]) {
        const [problem] = mediaBatchProblems({
          requirement: { minDurationForOne: requirement.minDurationForOne },
          samples,
          title,
          label,
          strict: limits.strict ?? true,
        })
        if (problem) throw new ProviderError('invalid_input', problem)
      }
    }
    if (ark && kind === 'video') {
      uploads.push({ index: content.length, ref, file })
      content.push({ kind, url: '' })
      continue
    }
    const encoded = toBase64(file.data)
    bytes += encoded.length
    if (bytes > 63 * 1024 * 1024)
      throw new ProviderError('invalid_input', '参考素材编码后超过请求上限，请缩短或压缩素材')
    const mime = file.mime.toLowerCase()
    content.push({ kind, url: `data:${AUDIO_FORMAT[mime] ?? mime};base64,${encoded}` })
  }
  // 所有素材校验完成后才上传，避免后续非法素材导致无用的远端写入。
  await Promise.all(
    uploads.map(async ({ index, ref, file }) => {
      content[index]!.url = await limits.uploadVideo!(ref, file)
    }),
  )
  return content
}

/** Format references for providers that require explicit content parts. */
export async function videoReferences(...args: Parameters<typeof videoReferenceSources>) {
  const sources = await videoReferenceSources(...args)
  return sources.map(({ kind, url }): Record<string, unknown> => ({
    type: `${kind}_url`,
    [`${kind}_url`]: { url },
    role: `reference_${kind}`,
  }))
}
