import type { AdapterContext, AssetRef, LoadedFile } from '@modelbay/core'
import { readAsset } from '@modelbay/shared'

/** MiniMax 读取素材库时优先采用引用的 MIME，宿主直接提供的文件和元数据原样使用。 */
export function fileReader(ctx: AdapterContext, missing = '需要宿主注入 files 才能读取参考素材') {
  return async (ref: AssetRef): Promise<LoadedFile> => {
    const file = await readAsset(ctx, ref, missing)
    return ctx.files ? file : { data: file.data, mime: ref.mime ?? file.mime }
  }
}
