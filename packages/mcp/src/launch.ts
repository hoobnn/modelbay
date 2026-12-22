/**
 * 启动逻辑：从注册表找到平台、读取密钥、创建注入了 Node 扩展的适配器、生成工具、启动 stdio server。
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { createAdapterContext, missingSecrets, readSecrets } from 'modelbay'
import type { ModelExecutor, PlatformAdapter, PlatformDescriptor } from 'modelbay'
import { PLATFORMS, findPlatform } from 'modelbay'
import { createNodeAdapters } from 'modelbay/node'
import { createMcpAssetSource } from './assets'
import { generateTools, listTools } from './generate'
import { createHandlers } from './routing'
import { createServer } from './server'
import { attachStdioTransport } from './stdio-transport'
import { createUnifiedHandlers } from './unified'
import {
  DEFAULT_MODELS_ENV_VAR,
  GROUP_ENV_VAR,
  PLATFORM_TOOLS_ENV_VAR,
  TOOL_DETAIL_ENV_VAR,
  TOOLS_ENV_VAR,
  SKILLS_ENV_VAR,
  OUT_DIR_ENV_VAR,
  MCP_TOOL_GROUPS,
  TOOL_GROUPS,
  type GeneratedToolSet,
  type ServerHandlers,
  type ToolGroup,
} from './types'

/** 版本号以 package.json 为准（源码和 dist 都在包目录下一层），发版时不用改代码。 */
export const VERSION: string = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version

/** 有 MCP 工具目录的平台。 */
export function mcpPlatforms(): PlatformDescriptor[] {
  return PLATFORMS.filter((platform) => platform.mcp)
}

/** 按平台键查有 MCP 工具目录的平台；找不到时抛出带可选清单的错误。 */
export function resolvePlatform(key: string): PlatformDescriptor {
  const platform = findPlatform(key)
  if (platform?.mcp) return platform
  const keys = mcpPlatforms().map((item) => item.key)
  throw new Error(`未知的 MCP 平台「${key}」，可选：${keys.join('、')}`)
}

/**
 * 创建平台的适配器（注入 Node 专属能力），取服务主渠道的那一个。
 * 失败时返回 undefined：tools/list 照常可用，tools/call 返回「适配器未就绪」。
 */
export async function loadAdapter(
  platform: PlatformDescriptor,
): Promise<PlatformAdapter | undefined> {
  return primaryAdapter(platform, await loadAdapters(platform))
}

/** 创建平台的全部适配器（多渠道平台如方舟有按量、套餐两个）；失败时返回空数组。 */
async function loadAdapters(platform: PlatformDescriptor): Promise<PlatformAdapter[]> {
  try {
    return await createNodeAdapters(platform)
  } catch (error) {
    process.stderr.write(
      `[modelbay-mcp ${platform.key}] 平台适配器暂不可用：${error instanceof Error ? error.message : String(error)}\n`,
    )
    return []
  }
}

/**
 * 不指定模型时实际用哪个渠道：主渠道的 key 配了就是主渠道，否则是第一个配了 key 的渠道。
 * 工具清单里的默认模型和调用时的默认路由都按它来，两者保持一致。
 */
export function effectiveChannel(
  platform: Pick<PlatformDescriptor, 'primaryChannel' | 'channelSecrets'>,
  has: (name: string) => boolean,
): string {
  const table = platform.channelSecrets
  if (!table) return platform.primaryChannel
  const ready = (channel: string) => (table[channel] ?? []).some(has)
  if (!table[platform.primaryChannel] || ready(platform.primaryChannel))
    return platform.primaryChannel
  return Object.keys(table).find(ready) ?? platform.primaryChannel
}

function primaryAdapter(
  platform: PlatformDescriptor,
  adapters: readonly PlatformAdapter[],
): PlatformAdapter | undefined {
  return (
    adapters.find((adapter) => adapter.channels.includes(platform.primaryChannel)) ?? adapters[0]
  )
}

export function resolveGroups(env: Record<string, string | undefined>): ToolGroup[] {
  const raw = env[GROUP_ENV_VAR]
  if (!raw) return [...MCP_TOOL_GROUPS.default]
  const groups = raw
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is ToolGroup => (TOOL_GROUPS as readonly string[]).includes(value))
  return groups.length > 0 ? groups : [...MCP_TOOL_GROUPS.default]
}

/** 逗号分隔的名称清单；未设置或留空返回 undefined，表示不筛选。 */
function nameList(raw: string | undefined): string[] | undefined {
  const names = raw
    ?.split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  return names?.length ? names : undefined
}

/** `MODELBAY_MCP_OUT_DIR` → `<目录>/<平台>`；支持开头的 `~`，空值表示不落盘。 */
export function resolveOutDir(
  env: Record<string, string | undefined>,
  platformKey: string,
): string | undefined {
  const raw = env[OUT_DIR_ENV_VAR]?.trim()
  if (!raw) return undefined
  const home = env.HOME ?? homedir()
  const base = raw === '~' ? home : raw.startsWith('~/') ? join(home, raw.slice(2)) : raw
  return join(resolve(base), platformKey)
}

export interface StartOptions {
  /** Replaces the global fetch for provider requests and asset downloads. */
  fetch?: typeof fetch
  /** Optional per-server execution overrides, shared by the selected platform's tools. */
  executor?: Partial<ModelExecutor>
  env?: Record<string, string | undefined>
  input?: Readable
  output?: Writable
  onError?: (error: unknown) => void
}

export interface StartedServer {
  detach: () => void
  set: GeneratedToolSet
  groups: ToolGroup[]
}

export interface StartedUnifiedServer {
  detach: () => void
  handlers: ServerHandlers
}

/** 读取密钥、创建适配器并生成一个平台的工具与处理器；单平台入口和统一入口共用。 */
async function openPlatform(
  platform: PlatformDescriptor,
  env: Record<string, string | undefined>,
  options: StartOptions,
  selection: { tools?: string[]; skills?: string[] },
) {
  const name = `modelbay-mcp ${platform.key}`
  const adapters = await loadAdapters(platform)
  const adapter = primaryAdapter(platform, adapters)
  const secrets = readSecrets(platform.secrets, env)
  const context = createAdapterContext({
    executor: options.executor,
    ...(options.fetch ? { fetchImpl: options.fetch } : {}),
    secrets,
    assets: createMcpAssetSource(options.fetch ? { fetchImpl: options.fetch } : {}),
    log: (message, data) => {
      process.stderr.write(`[${name}] ${message} ${JSON.stringify(data ?? {})}\n`)
    },
  })
  const groups = resolveGroups(env)
  const channel = effectiveChannel(platform, (key) => Boolean(secrets[key]))
  const channels = Object.entries(platform.channelSecrets ?? {})
    .filter(([, keys]) => keys.some((key) => Boolean(secrets[key])))
    .map(([key]) => key)
  const set = generateTools(platform, {
    ...(adapter ? { adapter } : {}),
    channel,
    channels,
    ...(selection.tools ? { tools: selection.tools } : {}),
  })
  const handlers = createHandlers({
    set,
    adapter,
    adapters,
    ...(platform.channelSecrets ? { channelSecrets: platform.channelSecrets } : {}),
    context,
    groups,
    ...(selection.skills ? { skills: selection.skills } : {}),
    toolDetail: env[TOOL_DETAIL_ENV_VAR] === 'full' ? 'full' : 'compact',
    secrets: platform.secrets,
    primaryChannel: channel,
    defaultOutDir: resolveOutDir(env, platform.key),
    serverInfo: { name: `modelbay-mcp-${platform.key}`, version: VERSION },
  })
  const missing = missingSecrets(platform.secrets, (key) => Boolean(secrets[key]))
  return { platform, set, groups, adapter, handlers, missing, channels: [channel, ...channels] }
}

/**
 * 统一入口：一个连接提供所有已配置密钥的平台，工具按任务划分，模型按需查找。
 * 没配密钥的平台不启动，只在 `find_models` 的总览里说明缺哪个变量。
 */
export async function startUnifiedServer(
  options: StartOptions = {},
): Promise<StartedUnifiedServer> {
  const env = options.env ?? process.env
  const opened = await Promise.all(
    mcpPlatforms().map((platform) => openPlatform(platform, env, options, { skills: [] })),
  )
  const warn = (message: string) => process.stderr.write(`[modelbay-mcp] ${message}\n`)
  const handlers = createUnifiedHandlers({
    platforms: opened.map((item) => ({
      key: item.platform.key,
      title: item.platform.title,
      channels: [...new Set(item.channels)],
      set: item.set,
      groups: item.groups,
      handlers: item.handlers,
      missing: item.adapter ? item.missing : ['（平台适配器加载失败，见启动日志）'],
    })),
    tools: nameList(env[TOOLS_ENV_VAR]),
    platformTools: nameList(env[PLATFORM_TOOLS_ENV_VAR]),
    defaultModels: nameList(env[DEFAULT_MODELS_ENV_VAR]),
    skills: nameList(env[SKILLS_ENV_VAR]),
    serverInfo: { name: 'modelbay-mcp', version: VERSION },
    warn,
  })
  const enabled = opened.filter((item) => item.adapter && !item.missing.length)
  warn(
    `ready: ${(await handlers.listTools()).length} tools, platforms=${enabled.map((item) => item.platform.key).join(',') || 'none'}`,
  )
  const detach = attachStdioTransport(
    createServer(handlers),
    options.input ?? process.stdin,
    options.output ?? process.stdout,
    { onError: options.onError ?? ((error) => warn(String(error))) },
  )
  return { detach, handlers }
}

export async function startServer(key: string, options: StartOptions = {}): Promise<StartedServer> {
  const platform = resolvePlatform(key)
  const name = `modelbay-mcp ${platform.key}`
  const env = options.env ?? process.env
  const input = options.input ?? process.stdin
  const output = options.output ?? process.stdout

  const { set, groups, adapter, handlers } = await openPlatform(platform, env, options, {
    tools: nameList(env[TOOLS_ENV_VAR]),
    skills: nameList(env[SKILLS_ENV_VAR]),
  })
  const server = createServer(handlers)
  process.stderr.write(
    `[${name}] ready: ${listTools(set, groups).length}/${set.all.length} tools, groups=${groups.join(',')}, adapter=${adapter?.id ?? 'none'}\n`,
  )
  const detach = attachStdioTransport(server, input, output, {
    onError: options.onError ?? ((error) => process.stderr.write(`[${name}] ${String(error)}\n`)),
  })
  return { detach, set, groups }
}
