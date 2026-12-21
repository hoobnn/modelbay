import { z } from 'zod'

/** Namespaced identifier of an adapter or model, in lowercase vendor/name form. */
export const NAMESPACED_ID = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9.-]*$/
export const NamespacedId = z.string().regex(NAMESPACED_ID, '格式应为 vendor/name，全小写')

export const vendorOf = (id: string) => id.slice(0, id.indexOf('/'))

/** Prefix a wire model ID with its billing channel. */
export const modelRef = (channel: string, model: string) => `${channel}:${model}`

/**
 * Split a channel-qualified reference on its first colon.
 * A model ID can itself contain colons, for example a version tag.
 */
export function parseModelRef(ref: string): { channel: string; model: string } | null {
  const colon = ref.indexOf(':')
  if (colon <= 0 || colon === ref.length - 1) return null
  return { channel: ref.slice(0, colon), model: ref.slice(colon + 1) }
}

/** Remove a recognized channel prefix and preserve unqualified wire IDs. */
export function stripModelChannel(ref: string, channels: readonly string[]): string {
  const target = parseModelRef(ref)
  return target && channels.includes(target.channel) ? target.model : ref
}
