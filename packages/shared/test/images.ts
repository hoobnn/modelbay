import sharp from 'sharp'

/** 生成一张灰度恒定的 RGB 图片。 */
export function solid(width: number, height: number, value: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: value, g: value, b: value } },
  })
    .png()
    .toBuffer()
}

/** 蒙版左半为黑色，右半取指定的灰度。 */
export async function halfMask(width: number, height: number, value: number) {
  const right = await solid(width, height, value)
  return sharp({
    create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite([{ input: right, left: Math.floor(width / 2), top: 0 }])
    .png()
    .toBuffer()
}
