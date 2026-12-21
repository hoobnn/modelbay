import type { ModelExecutor } from '@modelbay/core'

/** Keep each SDK dependency behind the operation that needs it. */
export const vercelExecutor: ModelExecutor = {
  async chat(request) {
    return (await import('./chat')).chat(request)
  },
  async image(request) {
    return request.protocol === 'seedream'
      ? (await import('./seedream')).generate(request)
      : (await import('./openai-image')).generate(request)
  },
  async embed(request) {
    return (await import('./embedding')).embed(request)
  },
  async startVideo(request, submitNative) {
    return (await import('./video')).startVideo(request, submitNative)
  },
  async *events(stream) {
    yield* (await import('./events')).events(stream)
  },
}
