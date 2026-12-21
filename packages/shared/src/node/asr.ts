/** 流式语音识别共用帧的压缩和长度校验。序号、扩展头和结束标志在各自的协议里解释。 */
import { gzipSync, gunzipSync } from 'node:zlib'
import { ProviderError } from '@modelbay/core'

/** Build one binary ASR frame (gzip-compressed payload + 12-byte header). */
export function asrFrame(type: number, sequence: number, payload: Uint8Array): Buffer {
  const compressed = gzipSync(payload)
  const header = Buffer.alloc(12)
  header[0] = 0x11
  header[1] = (type << 4) | (sequence < 0 ? 3 : 1)
  header[2] = type === 1 ? 0x11 : 0x01
  header.writeInt32BE(sequence, 4)
  header.writeUInt32BE(compressed.length, 8)
  return Buffer.concat([header, compressed])
}

export function readAsrPayload(
  data: Buffer,
  offset: number,
  invalid: () => ProviderError,
): unknown {
  if (data.length < offset + 4) throw invalid()
  const size = data.readUInt32BE(offset)
  offset += 4
  if (offset + size !== data.length) throw invalid()
  let body = data.subarray(offset)
  if ((data[2]! & 15) === 1) body = gunzipSync(body, { maxOutputLength: 8 * 1024 * 1024 })
  if (data[2]! >> 4 !== 1) throw invalid()
  return JSON.parse(body.toString())
}

export function pcmSegments(
  pcm: { data: Uint8Array; rate: number; channel: number; bits: number },
  segmentMs: number,
): Uint8Array[] {
  const frameSize = (pcm.channel * pcm.bits) / 8
  if (!pcm.data.length) throw new ProviderError('invalid_input', '识别音频为空')
  if (pcm.data.length % frameSize !== 0)
    throw new ProviderError('invalid_input', 'PCM 未按采样帧对齐')
  const bytesPerSegment = Math.max(frameSize, Math.round((pcm.rate * segmentMs) / 1000) * frameSize)
  const segments: Uint8Array[] = []
  for (let offset = 0; offset < pcm.data.length; offset += bytesPerSegment) {
    segments.push(pcm.data.subarray(offset, Math.min(offset + bytesPerSegment, pcm.data.length)))
  }
  return segments
}
