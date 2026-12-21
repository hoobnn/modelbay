import { parseJsonEventStream } from '@ai-sdk/provider-utils'
import { z } from 'zod'
import type { Json } from '../http'

/**
 * Parse vendor events with the AI SDK's SSE decoder. The caller owns the
 * terminal event, business errors and any non-standard fields.
 */
export async function* events(stream: ReadableStream<Uint8Array>): AsyncIterable<Json | null> {
  const reader = parseJsonEventStream({ stream, schema: z.looseObject({}) }).getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      yield value.success ? value.value : null
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
