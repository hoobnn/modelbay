/** 异步任务：提交图像任务、查询、取消，以及把任务结果转成统一输出。 */
import {
  ProviderError,
  type AdapterContext,
  type PollResult,
  type ProviderOutput,
} from '@modelbay/core'
import { parseTranscription } from './asr'
import { asJson, arr, pollAfter, remoteError, requestJson, type Json } from './http'
import { choiceContents, parseUsage } from './tts'

const TASKS = '/api/v1/tasks'

export function fileOutput(
  kind: 'image' | 'video' | 'audio',
  url: unknown,
  format?: string,
): ProviderOutput {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url))
    throw new ProviderError('unknown', '百炼生成结果缺少文件地址')
  const secure = new URL(url)
  secure.protocol = 'https:'
  return {
    type: 'file',
    kind,
    url: secure.href,
    mime:
      format === 'mov'
        ? 'video/quicktime'
        : format === 'jpg'
          ? 'image/jpeg'
          : format === 'webp'
            ? 'image/webp'
            : kind === 'image'
              ? 'image/png'
              : kind === 'video'
                ? 'video/mp4'
                : format === 'mp3'
                  ? 'audio/mpeg'
                  : 'audio/wav',
    name: `bailian.${format ?? (kind === 'image' ? 'png' : kind === 'video' ? 'mp4' : 'wav')}`,
  }
}

/** 转售生图可以选 jpeg / webp 输出，任务结果里不带格式，只能看地址的扩展名。 */
function imageFormat(url: string): string {
  const ext = /\.(jpe?g|webp)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase()
  return ext === 'webp' ? 'webp' : ext ? 'jpg' : 'png'
}

/**
 * 文件转写任务的结果：子任务各有 transcription_url（24 小时有效）。官方说明任意子任务成功即整体
 * SUCCEEDED，所以逐个看 subtask_status；读回的 JSON 给出全文和带时间戳（秒）的句子。
 */
async function transcriptionResult(
  subtasks: Json[],
  data: Json,
  ctx: AdapterContext,
): Promise<PollResult> {
  const done = subtasks.filter(
    (task) => task.subtask_status === 'SUCCEEDED' && typeof task.transcription_url === 'string',
  )
  if (!done.length) {
    const failed = asJson(subtasks[0])
    const mapped = remoteError(200, failed, ctx)
    return {
      state: 'failed',
      error: {
        code: mapped.code,
        message: failed.message ? mapped.message : '文件转写子任务失败',
        retryable: mapped.retryable,
      },
    }
  }
  const texts: string[] = []
  const segments: unknown[] = []
  for (const task of done) {
    const url = String(task.transcription_url)
    if (!/^https:\/\//i.test(url)) throw new ProviderError('unknown', '转写结果地址不是 HTTPS')
    let res: Response
    try {
      res = await ctx.fetch(url, { signal: ctx.signal })
    } catch (cause) {
      throw new ProviderError(
        ctx.signal.aborted ? 'cancelled' : 'unavailable',
        '读取转写结果失败',
        {
          cause,
        },
      )
    }
    if (!res.ok)
      throw new ProviderError(
        'unavailable',
        `读取转写结果失败（HTTP ${res.status}），可稍后重新查询`,
      )
    const parsed = parseTranscription(asJson(await res.json()))
    if (parsed.text) texts.push(parsed.text)
    segments.push(...parsed.segments)
  }
  return {
    state: 'succeeded',
    outputs: [
      { type: 'text', text: texts.join('\n') },
      { type: 'json', value: { segments } },
    ],
    usage: parseUsage(data),
  }
}

export async function pollTask(remoteId: string, ctx: AdapterContext): Promise<PollResult> {
  const data = await requestJson(ctx, `${TASKS}/${encodeURIComponent(remoteId)}`)
  const output = asJson(data.output)
  const status = output.task_status
  if (status === 'PENDING' || status === 'RUNNING')
    return {
      state: 'pending',
      pollAfterMs: pollAfter(ctx),
      remote: status === 'PENDING' ? 'queued' : 'running',
    }
  if (status === 'SUCCEEDED') {
    const subtasks = arr(output.results)
      .map(asJson)
      .filter((result) => 'subtask_status' in result || 'transcription_url' in result)
    if (subtasks.length) return transcriptionResult(subtasks, data, ctx)
    // 音乐：WAV 是同一首歌的无损版本，最长约 100 MB，只给链接，不随结果下载
    if (output.audio_url) {
      const { title, lyrics, timed_lyrics, raw_audio_url } = output
      return {
        state: 'succeeded',
        outputs: [
          fileOutput('audio', output.audio_url, 'mp3'),
          { type: 'json', value: { title, lyrics, timed_lyrics, raw_audio_url } },
        ],
        usage: parseUsage(data),
      }
    }
    if (Array.isArray(output.choices)) {
      const urls = choiceContents(data)
        .map((part) => part.image)
        .filter((url) => typeof url === 'string')
      if (!urls.length) throw new ProviderError('unknown', '百炼没有返回生成图片')
      return {
        state: 'succeeded',
        outputs: urls.map((url) => fileOutput('image', url, imageFormat(url))),
        usage: parseUsage(data),
      }
    }
    if (Array.isArray(output.results)) {
      const urls = arr(output.results)
        .map(asJson)
        .filter((result) => typeof result.url === 'string')
        .map((result) => result.url)
      if (!urls.length) throw new ProviderError('unknown', '百炼没有返回编辑后的图片')
      return {
        state: 'succeeded',
        outputs: urls.map((url) => fileOutput('image', url)),
        usage: parseUsage(data),
      }
    }
    return {
      state: 'succeeded',
      outputs: [
        fileOutput(
          'video',
          output.video_url ?? asJson(output.results).video_url,
          output.output_format === 'mov' ? 'mov' : undefined,
        ),
        ...(output.last_frame_url ? [fileOutput('image', output.last_frame_url, 'jpg')] : []),
        // 只有可灵 4.5 Preview 的 480P 样片返回 id，转正片时作为 draft_id 传回
        ...(typeof output.id === 'string'
          ? [{ type: 'json' as const, value: { draft_id: output.id } }]
          : []),
      ],
      usage: parseUsage(data),
    }
  }
  if (status === 'CANCELED' || status === 'CANCELLED')
    return { state: 'failed', error: { code: 'cancelled', message: '百炼任务已取消' } }
  // 查询异常不等于远端生成失败；抛错让宿主保留任务 ID，避免恢复时再次付费提交。
  if (status !== 'FAILED')
    throw new ProviderError('unknown', '百炼返回未知任务状态，请保留原任务并恢复查询')
  const mapped = remoteError(200, output, ctx)
  return {
    state: 'failed',
    error: {
      code: mapped.code,
      message: output.message ? mapped.message : `百炼任务状态：${String(status)}`,
      retryable: mapped.retryable,
    },
  }
}

export async function cancelTask(remoteId: string, ctx: AdapterContext): Promise<void> {
  const data = await requestJson(ctx, `${TASKS}/${encodeURIComponent(remoteId)}/cancel`, {})
  const output = asJson(data.output)
  if (
    output.code ||
    (output.task_status && !['CANCELED', 'CANCELLED'].includes(String(output.task_status)))
  )
    throw remoteError(400, output, ctx)
}
