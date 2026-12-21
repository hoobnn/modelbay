import {
  ProviderError,
  toBase64,
  type AdapterContext,
  type AssetRef,
  type LoadedFile,
} from '@modelbay/core'

type AssetContext = Pick<AdapterContext, 'files' | 'assets'>

/** 优先读取宿主提供的完整媒体信息。只有未注入 files 时才走素材库。 */
export async function readAsset(
  ctx: AssetContext,
  ref: AssetRef,
  missingSource = '读取素材需要宿主提供 files 或 assets',
): Promise<LoadedFile> {
  if (ctx.files) return ctx.files.read(ref)
  if (ctx.assets) return ctx.assets.load(ref.assetId)
  throw new ProviderError('invalid_input', missingSource)
}

export interface ImageRule {
  /** 资产不是图片时的报错；不填则只看 MIME */
  notImage?: string
  /** 小写后的 MIME 是否接受 */
  accept: (mime: string) => boolean
  badMime: string
  /** 允许的最大字节数（含） */
  maxBytes?: number
  /** 超过大小时的报错；不允许空文件时空文件也报它 */
  tooLarge: string
  allowEmpty?: boolean
}

/** 读参考图并编码成 base64 data URL */
export async function imageDataUrl(
  read: (ref: AssetRef) => Promise<LoadedFile>,
  ref: AssetRef,
  rule: ImageRule,
): Promise<string> {
  if (rule.notImage && ref.kind !== 'image') throw new ProviderError('invalid_input', rule.notImage)
  const file = await read(ref)
  const mime = file.mime.toLowerCase()
  if (!rule.accept(mime)) throw new ProviderError('invalid_input', rule.badMime)
  if (
    (!rule.allowEmpty && !file.data.length) ||
    (rule.maxBytes !== undefined && file.data.length > rule.maxBytes)
  )
    throw new ProviderError('invalid_input', rule.tooLarge)
  return `data:${mime};base64,${toBase64(file.data)}`
}
