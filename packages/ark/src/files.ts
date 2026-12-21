/**
 * 素材读取：宿主给了 `ctx.files`（带时长 / 宽高 / 编码的元数据）就用它；
 * 只有 `ctx.assets`（MCP / CLI 的素材库）时退回字节读取，此时没有元数据可校验。
 */
import type { AdapterContext, AssetRef, LoadedFile } from '@modelbay/core'
import { imageDataUrl, readAsset, type ImageRule } from '@modelbay/shared'

/** 方舟图片参考 / 首尾帧 / 对话图片的格式与大小要求（须小于 30 MB）。 */
const IMAGE_RULE: ImageRule = {
  notImage: '火山方舟此输入仅支持图片参考；本地视频 / 音频参考需预先上传至平台素材库',
  accept: (mime) => /^image\/(jpeg|png|webp|bmp|tiff|gif|heic|heif)$/.test(mime),
  badMime: '参考图片 MIME 格式不受火山方舟支持',
  maxBytes: 30 * 1024 * 1024 - 1,
  tooLarge: '参考图片必须非空且小于 30 MB',
}

/** 读一份素材；两种来源都没有时报 invalid_input。 */
export async function readFile(
  ctx: Pick<AdapterContext, 'files' | 'assets'>,
  ref: AssetRef,
): Promise<LoadedFile> {
  const asset = await readAsset(ctx, ref, '火山方舟需要宿主注入 files 或 assets 才能读取素材')
  if (ctx.files) return asset
  return { data: asset.data, mime: asset.mime || ref.mime || 'application/octet-stream' }
}

export function imageData(
  ctx: Pick<AdapterContext, 'files' | 'assets'>,
  ref: AssetRef,
): Promise<string> {
  return imageDataUrl((image) => readFile(ctx, image), ref, IMAGE_RULE)
}
