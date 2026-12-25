/** 素材的读取、内联与临时 OSS 上传；图片、视频和语音识别共用。 */
import {
  ProviderError,
  type AdapterContext,
  type AssetRef,
  type LoadedFile,
  type ModelLimits,
  type ResolvedModel,
} from '@modelbay/core'
import { imageDataUrl } from '@modelbay/shared'
import { asJson, readAsset, remoteError, requestJson } from './http'
import { isPublicUrl, resaleVideo } from './resale'

const FILE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm': 'webm',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
}

/** 解析后的模型与渠道；`directMedia` 表示渠道直接接收公网素材地址。 */
export type Resolved = ResolvedModel & { directMedia?: boolean }

/** 模型的限制以声明为准，渠道上的限制覆盖模型上的。 */
export function modelLimits({ declaration, channel }: Resolved): ModelLimits {
  return { ...declaration.limits, ...channel.limits }
}

/** Upload an asset to the DashScope temporary OSS store; returns an `oss://` address. */
export async function uploadAsset(
  ctx: AdapterContext,
  ref: AssetRef,
  model: string,
  /** 覆盖要上传的字节（Node 子路径用来上传处理后的蒙版）；此时 ref.mime 为准。 */
  data?: Uint8Array,
  /** 已经读过的素材，避免重复读取。 */
  loaded?: LoadedFile,
  sizeLimitMB?: number,
): Promise<string> {
  const source = data ? undefined : (loaded ?? (await readAsset(ctx, ref)))
  const mime = (data ? ref.mime || 'image/png' : source!.mime || ref.mime || '').toLowerCase()
  const ext = FILE_EXT[mime]
  if (!ext) throw new ProviderError('invalid_input', `上传素材格式不支持：${mime}`)
  const maxBytes =
    (sizeLimitMB ?? (mime.startsWith('image/') ? 20 : mime.startsWith('audio/') ? 15 : 100)) *
    1024 *
    1024
  const payload = data ?? source!.data
  if (!payload.length || payload.length > maxBytes)
    throw new ProviderError(
      'invalid_input',
      `上传素材为空或超过大小限制（${maxBytes / (1024 * 1024)}MB）`,
    )
  const policy = asJson(
    (await requestJson(ctx, `/api/v1/uploads?action=getPolicy&model=${encodeURIComponent(model)}`))
      .data,
  )
  const host = policy.upload_host
  const dir = policy.upload_dir
  if (typeof host !== 'string' || typeof dir !== 'string')
    throw new ProviderError('unknown', '百炼上传凭证缺少地址')
  const name = `${crypto.randomUUID()}.${ext}`
  const objectKey = `${dir}/${name}`
  const form = new FormData()
  const fields: Record<string, string> = {
    OSSAccessKeyId: 'oss_access_key_id',
    Signature: 'signature',
    policy: 'policy',
    'x-oss-object-acl': 'x_oss_object_acl',
    'x-oss-forbid-overwrite': 'x_oss_forbid_overwrite',
  }
  for (const [field, sourceKey] of Object.entries(fields)) {
    const value = policy[sourceKey]
    if (typeof value !== 'string') throw new ProviderError('unknown', '百炼上传凭证不完整')
    form.append(field, value)
  }
  form.append('key', objectKey)
  form.append('success_action_status', '200')
  form.append('file', new Blob([new Uint8Array(payload)], { type: mime }), name)
  let res: Response
  try {
    res = await ctx.fetch(host, { method: 'POST', body: form, signal: ctx.signal })
  } catch (cause) {
    throw new ProviderError(ctx.signal.aborted ? 'cancelled' : 'unavailable', '参考素材上传失败', {
      cause,
    })
  }
  if (!res.ok) throw remoteError(res.status, {}, ctx)
  return `oss://${objectKey}`
}

/** Encode an image AssetRef as a data URL for `text.chat` / `image.generate`. */
export function inlineImage(ctx: AdapterContext, ref: AssetRef): Promise<string> {
  return imageDataUrl((image) => readAsset(ctx, image), ref, {
    accept: (mime) => mime.startsWith('image/'),
    badMime: '参考资产必须是图片',
    maxBytes: 10 * 1024 * 1024,
    tooLarge: '参考图片超过 10 MB',
    allowEmpty: true,
  })
}

/** 套餐支持公开素材和临时 OSS 地址。视频文件不能以 Data URI 提交。 */
export function directMedia(ref: AssetRef, resolved: Resolved): string | undefined {
  // 转售模型的官方接口直接收公网地址，不用先下载再上传
  if (resaleVideo(resolved.channel.protocol) && isPublicUrl(ref.assetId)) return ref.assetId
  if (!resolved.directMedia) return undefined
  if (/^(?:https?|oss):\/\/\S+$/i.test(ref.assetId)) return ref.assetId
  if (ref.kind !== 'video' && ref.assetId.startsWith(`data:${ref.kind}/`)) return ref.assetId
  return undefined
}
