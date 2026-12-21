import { z } from 'zod'
import { ProviderError } from './provider'

export const AssetKind = z.enum(['image', 'video', 'audio', 'file'])
export type AssetKind = z.infer<typeof AssetKind>

/** A media identifier resolved by the host when an adapter needs its contents. */
export interface AssetRef {
  assetId: string
  kind: AssetKind
  mime?: string
}

/** 一次文件读取的结果：字节、MIME 与探测到的媒体元数据（时长 / 宽高 / 编码）。 */
export interface LoadedFile {
  data: Uint8Array
  mime: string
  duration?: number
  width?: number
  height?: number
  /** ffprobe 原文件编码名，例如 h264 / hevc；无法探测时缺省。 */
  videoCodec?: string
  /** 实际帧率（fps），分数帧率保留精度。 */
  frameRate?: number
  /** 全部音频流编码；空数组表示无音轨，缺省表示未知。 */
  audioCodecs?: string[]
}

export interface LoadedAsset {
  data: Uint8Array
  mime: string
  url?: string
}

export interface AssetSource {
  load(ref: string): Promise<LoadedAsset>
}

export class UrlAssetSource implements AssetSource {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async load(ref: string): Promise<LoadedAsset> {
    const response = await this.fetchImpl(ref)
    if (!response.ok)
      throw new ProviderError('unavailable', `素材读取失败：HTTP ${response.status}`)
    const mime = response.headers.get('content-type') ?? 'application/octet-stream'
    return { data: new Uint8Array(await response.arrayBuffer()), mime, url: ref }
  }
}
