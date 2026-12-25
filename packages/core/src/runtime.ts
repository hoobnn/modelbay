/**
 * 核心运行时：宿主差异通过接口注入，自带默认实现。
 * 只使用 fetch / Uint8Array / AbortSignal / crypto.subtle 这类各运行时都有的 API。
 */
import type { ProviderOutput, ProviderUsage, SubmitResult, PollResult } from './provider'
import { ProviderError } from './provider'

// ── 事件钩子：库代码不写 console.*，进度和用量都通过钩子上报 ──────────────

export interface UsageEvent extends ProviderUsage {
  platform?: string
  capability?: string
  model?: string
}

export interface ProgressEvent {
  platform?: string
  remoteId?: string
  state: 'submitted' | 'queued' | 'running' | 'succeeded' | 'failed'
  progress?: number
}

export interface ModelbayHooks {
  onUsage?(event: UsageEvent): void
  onProgress?(event: ProgressEvent): void
  onLog?(message: string, data?: Record<string, unknown>): void
}

export function emitUsage(hooks: ModelbayHooks | undefined, event: UsageEvent): void {
  hooks?.onUsage?.(event)
}

export function emitProgress(hooks: ModelbayHooks | undefined, event: ProgressEvent): void {
  hooks?.onProgress?.(event)
}

// ── 异步任务持久化：默认存内存，宿主可注入 SQLite 实现 ────────────────────

export interface JobRecord {
  id: string
  remoteId: string
  platform: string
  capability: string
  state: 'pending' | 'succeeded' | 'failed'
  createdAt: number
  outputs?: ProviderOutput[]
  usage?: ProviderUsage
  error?: string
}

export interface JobStore {
  save(record: JobRecord): void | Promise<void>
  get(id: string): JobRecord | undefined | Promise<JobRecord | undefined>
  list(): JobRecord[] | Promise<JobRecord[]>
}

export class InMemoryJobStore implements JobStore {
  private readonly records = new Map<string, JobRecord>()

  save(record: JobRecord): void {
    this.records.set(record.id, { ...record })
  }

  get(id: string): JobRecord | undefined {
    return this.records.get(id)
  }

  list(): JobRecord[] {
    return [...this.records.values()]
  }
}

export interface RunJobOptions {
  submit: () => Promise<SubmitResult>
  poll?: (remoteId: string) => Promise<PollResult>
  platform: string
  capability: string
  hooks?: ModelbayHooks
  store?: JobStore
  signal?: AbortSignal
  /** 最长等待时间，默认 10 分钟 */
  maxWaitMs?: number
}

export interface JobOutcome {
  outputs: ProviderOutput[]
  usage?: ProviderUsage
  remoteId?: string
}

const DEFAULT_POLL_DELAY_MS = 1000

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ProviderError('cancelled', '任务已取消')
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(finish, Math.max(0, ms))
    function finish() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    signal?.addEventListener('abort', finish, { once: true })
  })
}

/**
 * Poll an existing job without resubmitting it. Unless an initial delay is given,
 * query once immediately, even with a zero budget. Return the latest pending
 * result when the next query would start at or after the deadline.
 */
export async function pollJob(
  poll: () => Promise<PollResult>,
  options: {
    maxWaitMs: number
    signal?: AbortSignal
    initialDelayMs?: number
    /** Use this delay when a response omits its hint. Defaults to the previous delay or 1 s. */
    fallbackDelayMs?: number
    onPending?: (result: Extract<PollResult, { state: 'pending' }>) => void
  },
): Promise<PollResult> {
  const { signal } = options
  const deadline = Date.now() + options.maxWaitMs
  let wait = options.initialDelayMs
  let result: PollResult = { state: 'pending' }
  for (;;) {
    checkCancelled(signal)
    if (wait !== undefined) {
      const remaining = deadline - Date.now()
      if (!(remaining > 0)) return result
      await delay(Math.min(wait, remaining), signal)
      checkCancelled(signal)
      if (wait >= remaining || Date.now() >= deadline) return result
    }
    result = await poll()
    if (result.state !== 'pending') return result
    options.onPending?.(result)
    wait = result.pollAfterMs ?? options.fallbackDelayMs ?? wait ?? DEFAULT_POLL_DELAY_MS
  }
}

/** 提交 + 轮询的完整生命周期：外部项目不用自己写轮询（G3） */
export async function runJob(options: RunJobOptions): Promise<JobOutcome> {
  const { submit, poll, hooks, store, signal, platform, capability } = options
  const maxWaitMs = options.maxWaitMs ?? 600_000
  const started = Date.now()
  checkCancelled(signal)
  const submitted = await submit()
  emitProgress(hooks, { platform, state: 'submitted' })

  if (submitted.state === 'succeeded') {
    emitUsage(hooks, { ...submitted.usage, platform, capability })
    emitProgress(hooks, { platform, state: 'succeeded' })
    return { outputs: submitted.outputs, ...(submitted.usage ? { usage: submitted.usage } : {}) }
  }

  if (!poll) throw new ProviderError('unavailable', '平台返回了异步任务，但没有实现轮询')

  const id = crypto.randomUUID()
  const record: JobRecord = {
    id,
    remoteId: submitted.remoteId,
    platform,
    capability,
    state: 'pending',
    createdAt: Date.now(),
  }
  await store?.save(record)

  const result = await pollJob(() => poll(submitted.remoteId), {
    signal,
    maxWaitMs: maxWaitMs - (Date.now() - started),
    initialDelayMs: submitted.pollAfterMs ?? DEFAULT_POLL_DELAY_MS,
    onPending(pending) {
      emitProgress(hooks, {
        platform,
        remoteId: submitted.remoteId,
        state: pending.remote === 'running' ? 'running' : 'queued',
        ...(pending.progress === undefined ? {} : { progress: pending.progress }),
      })
    },
  })
  if (result.state === 'pending') {
    throw new ProviderError('timeout', `任务超过 ${maxWaitMs}ms 仍未完成`)
  }
  if (result.state === 'failed') {
    record.state = 'failed'
    record.error = result.error.message
    await store?.save(record)
    emitProgress(hooks, { platform, remoteId: submitted.remoteId, state: 'failed' })
    throw new ProviderError(result.error.code, result.error.message, {
      retryable: result.error.retryable,
    })
  }
  record.state = 'succeeded'
  record.outputs = result.outputs
  record.usage = result.usage
  await store?.save(record)
  emitUsage(hooks, { ...result.usage, platform, capability })
  emitProgress(hooks, { platform, remoteId: submitted.remoteId, state: 'succeeded' })
  return {
    outputs: result.outputs,
    ...(result.usage ? { usage: result.usage } : {}),
    remoteId: submitted.remoteId,
  }
}

// ── 二进制工具：替代 Buffer，core 里不能用 Node 专属 API ─────────────────

/** 3 的倍数：每块单独编码后直接相连，中间不会出现填充。 */
const BASE64_CHUNK = 0x7ffe

/** 有原生实现的运行时（Node 25+、新版浏览器）直接用，否则分块编码。 */
export function toBase64(bytes: Uint8Array & { toBase64?(): string }): string {
  if (bytes.toBase64) return bytes.toBase64()
  let text = ''
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK)
    text += btoa(String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK)))
  return text
}

export function fromBase64(text: string): Uint8Array {
  const native = Uint8Array as { fromBase64?(text: string): Uint8Array }
  if (native.fromBase64) return native.fromBase64(text)
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** 夹具录制和日志脱敏：key、签名、账号 ID 一律替换成 <redacted> */
export function redact(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1<redacted>')
    .replace(/(sk-|api[_-]?key[=:]\s*)[A-Za-z0-9._-]+/gi, '$1<redacted>')
}

export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    out[key] = /authorization|api[-_]?key|token|signature|secret/i.test(key)
      ? '<redacted>'
      : redact(value)
  }
  return out
}
