/**
 * 上游文档对账的命令行入口。
 *
 *   vpx -s scripts/upstream/cli.ts coverage
 *     离线：检查每个声明的来源都是白名单里的官方 https 地址并带核对日期（pnpm verify 会跑）。
 *
 *   vpx -s scripts/upstream/cli.ts audit [--platform <key>]... [--apply] [--changes]
 *                                        [--offline] [--skeleton <id>]... [--today YYYY-MM-DD]
 *     抓取官方文档 → 抽取 → 和声明双向核对 → 报告写到 .upstream-docs/<平台>/report.md。
 *     --apply     当前日期在线对账完整后，把生命周期补丁写进声明文件
 *     --changes   和 .upstream-docs/baseline/ 里上一次的正文逐行比对，再更新基线
 *     --offline   不联网，用 .upstream-docs/ 里上一次抓到的全文重新对账（调试抽取规则用）
 *     --skeleton  给这些未声明的 ID 生成声明骨架，附在报告里
 *
 * 仓库里不存任何官方文档内容：每次都拿现抓的原文和声明核对。抓到的全文、报告和正文比对的基线
 * 只写到不进仓库的 .upstream-docs/，供本地查看、CI artifact 和 CI 缓存。
 */
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  audit,
  planCatalog,
  type DeclaredModel,
  type Gap,
  type LifecycleGap,
  type Snapshot,
} from './audit'
import { loadPages, type LoadOptions, type LoadPage } from './capture'
import { compareCaptures, nextBaseline, renderChanges } from './changes'
import {
  applyLifecycles,
  coverageProblems,
  defaultVendor,
  loadDeclarations,
  platformKeys,
  ROOT,
  skeleton,
  toDeclared,
} from './declarations'
import { closeRenderer, fetchPage, linksIn, type FetchOptions } from './fetch'
import { dates, imageCount, normalizeSnapshot, parseRows } from './markdown'
import { type PageStatus, renderNotifications, renderReport } from './report'
import {
  captureCoverage,
  readCapture,
  writeCapture,
  type CapturedPage,
  type PageEntry,
} from './snapshots'
import { isOfficialUrl, type PlatformSources, SOURCES } from './sources'

const CACHE_DIR = join(ROOT, '.upstream-docs')
/** 正文比对的基线，和当次结果分开放，CI 单独缓存。 */
const BASELINE_DIR = join(CACHE_DIR, 'baseline')

function today(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
}

function sourcesOf(platform: string): PlatformSources {
  return SOURCES.find((item) => item.key === platform) ?? { key: platform, pages: [] }
}

/** 目录页 + 声明里引用的其他来源页。 */
function plannedPages(platform: string, declaredSources: string[]): PageEntry[] {
  const config = sourcesOf(platform)
  const pages: PageEntry[] = config.pages.map((page) => ({
    url: page.url,
    role: page.role,
    ...(page.channel ? { channel: page.channel } : {}),
    ...(page.planTier ? { planTier: page.planTier } : {}),
  }))
  const known = new Set(pages.map((page) => page.url))
  for (const url of [...new Set(declaredSources)].sort()) {
    if (!known.has(url)) pages.push({ url, role: 'reference' })
  }
  return pages
}

/** 公告索引页里链到的详情页，带上链接所在小节标题里的日期。 */
function followed(platform: string, entry: PageEntry, markdown: string): PageEntry[] {
  const pattern = sourcesOf(platform).pages.find((page) => page.url === entry.url)?.follow
  if (!pattern) return []
  const found = new Map<string, PageEntry>()
  for (const row of parseRows(markdown)) {
    for (const url of linksIn(row.raw)) {
      if (!pattern.test(url) || found.has(url) || !isOfficialUrl(url)) continue
      const contextDates = dates(row.path.map((heading) => heading.text).join(' '))
      found.set(url, { url, role: 'deprecation', ...(contextDates.length ? { contextDates } : {}) })
    }
  }
  return [...found.values()]
}

const fetchCapture = (entry: PageEntry, options?: FetchOptions): Promise<CapturedPage> =>
  fetchPage(entry.url, options).then(
    (page): CapturedPage => ({
      entry: { ...entry, method: page.method },
      markdown: normalizeSnapshot(page.markdown),
    }),
    (error: unknown): CapturedPage => ({
      entry,
      error: error instanceof Error ? error.message : String(error),
    }),
  )

function replayCapture(directory: string): LoadPage {
  const cached = new Map(readCapture(directory).map((item) => [item.entry.url, item]))
  return (entry) => {
    const item = cached.get(entry.url)
    return item?.markdown !== undefined
      ? { entry: { ...entry, method: 'offline' }, markdown: item.markdown }
      : { entry, error: item?.error ?? '缓存缺少该来源页' }
  }
}

/** 套餐页认不出模型清单时按抓取失败处理。 */
function withCatalogCheck(load: LoadPage): LoadPage {
  return async (entry) => {
    const page = await load(entry)
    return entry.planTier && page.markdown !== undefined && !planCatalog(page.markdown).size
      ? { entry: page.entry, error: '未识别套餐模型清单' }
      : page
  }
}

/** 和基线比对正文后更新基线。没有基线时只建立，不把全文当成变更。 */
function trackChanges(platform: string, captured: CapturedPage[], declared: DeclaredModel[]) {
  const directory = join(BASELINE_DIR, platform)
  const baseline = readCapture(directory).filter((page) => page.markdown !== undefined)
  const changes = baseline.length
    ? compareCaptures(baseline, captured, declared)
    : { pages: [], notices: [] }
  mkdirSync(directory, { recursive: true })
  writeCapture(directory, nextBaseline(baseline, captured))
  return { ...changes, established: baseline.length === 0 }
}

async function captureAll(
  platform: string,
  planned: PageEntry[],
  options: Omit<LoadOptions, 'limit'>,
): Promise<CapturedPage[]> {
  const first = await loadPages(planned, { ...options, limit: 4 })
  const extra = first.flatMap((item) =>
    item.markdown ? followed(platform, item.entry, item.markdown) : [],
  )
  // 跟进到的公告如果也是某个声明的来源页，按公告处理（带上下文日期）
  const byUrl = new Map(first.map((item) => [item.entry.url, item]))
  const fresh: PageEntry[] = []
  for (const entry of extra) {
    const existing = byUrl.get(entry.url)
    if (existing) existing.entry = { ...existing.entry, ...entry, method: existing.entry.method }
    else if (!fresh.some((item) => item.url === entry.url)) fresh.push(entry)
  }
  const second = await loadPages(fresh, { ...options, limit: 2 })
  return [...first, ...second]
}

/** 某渠道少一页列表证据，就暂停该渠道的列表核对。 */
function usableSnapshots(captured: CapturedPage[]): Snapshot[] {
  const brokenChannels = new Set(
    captured.flatMap((item) =>
      item.markdown === undefined && item.entry.role === 'list' && item.entry.channel
        ? [item.entry.channel]
        : [],
    ),
  )
  return captured.flatMap(({ entry, markdown }) => {
    if (
      markdown === undefined ||
      (entry.role === 'list' && brokenChannels.has(entry.channel ?? ''))
    )
      return []
    return [{ ...entry, markdown }]
  })
}

interface AuditResult {
  platform: string
  gaps: Gap[]
  changedPages: number
  errors: number
  complete: boolean
  lifecycleComplete: boolean
}

async function auditPlatform(
  platform: string,
  options: {
    apply: boolean
    changes: boolean
    offline: boolean
    today: string
    skeletons: string[]
  },
): Promise<AuditResult> {
  const declarations = loadDeclarations(platform)
  const declared = declarations.map(toDeclared)
  const directory = join(CACHE_DIR, platform)
  const planned = plannedPages(
    platform,
    declared.flatMap((model) => model.sources),
  )
  const captured = await captureAll(
    platform,
    planned,
    options.offline
      ? { load: withCatalogCheck(replayCapture(directory)) }
      : {
          load: withCatalogCheck((entry) => fetchCapture(entry)),
          retry: {
            // 第一轮已经按档位退避过，补抓只试一次，免得限流时拖满任务时限
            load: withCatalogCheck((entry) => fetchCapture(entry, { retryDelaysMs: [0] })),
            delayMs: 30_000,
          },
        },
  )
  if (!options.offline) writeCapture(directory, captured)

  const pages: PageStatus[] = captured.map(({ entry: { url, role, method }, markdown, error }) => ({
    url,
    role,
    method,
    error,
    // 其他档位的页面到处是配图，只有公告需要提示
    images: role === 'deprecation' && markdown ? imageCount(markdown) : 0,
  }))
  const { failedUrls, complete, lifecycleComplete } = captureCoverage(captured)

  const { pages: _pages, key: _key, ...rules } = sourcesOf(platform)
  const gaps = audit({
    platform,
    today: options.today,
    snapshots: usableSnapshots(captured),
    declared,
    failedUrls,
    ...rules,
  })

  const lifecycle = gaps.filter((gap): gap is LifecycleGap => gap.kind === 'lifecycle')
  const applied =
    options.apply && lifecycleComplete
      ? applyLifecycles(
          platform,
          lifecycle.filter((gap) => !gap.channel),
          options.today,
        ).map((path) => relative(ROOT, path))
      : []
  const vendor = defaultVendor(declarations)
  const wanted = new Set(options.skeletons.map((id) => id.toLowerCase()))
  const skeletons = new Map<string, string>()
  for (const gap of gaps) {
    if (gap.kind === 'undeclared' && wanted.has(gap.id.toLowerCase())) {
      skeletons.set(`${gap.channel}\n${gap.id}`, skeleton(gap, vendor, options.today))
    }
  }

  const input = { platform, gaps, pages, complete, lifecycleComplete, applied, skeletons }
  mkdirSync(directory, { recursive: true })
  const changes = options.changes ? trackChanges(platform, captured, declared) : undefined
  const report = [renderReport(input)]
  if (changes) {
    report.push(
      changes.established
        ? '已建立正文比对基线，下次运行开始报告变更。\n'
        : `${renderChanges(platform, changes) || '官方文档正文没有变更。'}\n`,
    )
    writeFileSync(
      join(directory, 'changes.md'),
      renderChanges(platform, changes, { maxLines: 60, maxLength: 50_000 }),
    )
  } else rmSync(join(directory, 'changes.md'), { force: true })
  writeFileSync(join(directory, 'report.md'), report.join('\n'))
  // 空文件表示已核实无差距，缺文件表示证据不足。重放时也不能留下旧通知。
  const notifications = renderNotifications(input)
  for (const kind of ['lifecycle', 'daily', 'digest'] as const) {
    const path = join(directory, `${kind}.md`)
    if (kind === 'lifecycle' ? lifecycleComplete : complete)
      writeFileSync(path, notifications[kind])
    else rmSync(path, { force: true })
  }

  return {
    platform,
    gaps,
    complete,
    lifecycleComplete,
    changedPages: changes ? changes.pages.length + changes.notices.length : 0,
    errors: failedUrls.length,
  }
}

function parseFlags(argv: string[]) {
  const platforms: string[] = []
  const skeletons: string[] = []
  let apply = false
  let changes = false
  let offline = false
  const currentDate = today()
  let date = currentDate
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--apply') apply = true
    else if (flag === '--changes') changes = true
    else if (flag === '--offline') offline = true
    else if (flag === '--platform') platforms.push(argv[(index += 1)] ?? '')
    else if (flag === '--skeleton') skeletons.push(argv[(index += 1)] ?? '')
    else if (flag === '--today') date = argv[(index += 1)] ?? ''
    else throw new Error(`未知参数：${flag}`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('--today 应为 YYYY-MM-DD')
  if (apply && (offline || date !== currentDate)) {
    throw new Error('--apply 需要使用当前日期在线对账')
  }
  if (changes && offline) throw new Error('--changes 需要在线抓取，不能和 --offline 同用')
  const keys = platformKeys()
  for (const key of platforms) {
    if (!keys.includes(key)) throw new Error(`未知平台：${key}（可选 ${keys.join('、')}）`)
  }
  return {
    platforms: platforms.length > 0 ? platforms : keys,
    apply,
    changes,
    offline,
    skeletons,
    today: date,
  }
}

function githubOutput(values: Record<string, string>) {
  const path = process.env.GITHUB_OUTPUT
  if (!path) return
  appendFileSync(
    path,
    Object.entries(values)
      .map(([key, value]) => `${key}=${value}\n`)
      .join(''),
  )
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  if (command === 'coverage') {
    const declarations = platformKeys().flatMap(loadDeclarations)
    const problems = coverageProblems(declarations, isOfficialUrl)
    if (problems.length > 0) {
      process.stderr.write(
        `声明来源检查失败：\n${problems.map((item) => `- ${item}`).join('\n')}\n`,
      )
      return 1
    }
    const total = new Set(declarations.map((item) => item.canonicalId)).size
    process.stdout.write(`声明来源检查通过：${total} 个声明都有官方 https 来源和核对日期\n`)
    return 0
  }
  if (command === 'audit') {
    const options = parseFlags(rest)
    const results: AuditResult[] = []
    try {
      for (const platform of options.platforms) {
        const result = await auditPlatform(platform, options)
        results.push(result)
        const count = (kind: Gap['kind']) => result.gaps.filter((gap) => gap.kind === kind).length
        process.stdout.write(
          `${platform}（${result.complete ? '完整' : '不完整'}）：生命周期 ${count('lifecycle')}，列表缺失 ${count('unlisted')}，` +
            `未声明 ${count('undeclared')}，抓取失败 ${result.errors}` +
            (options.changes ? `，正文变更 ${result.changedPages}` : '') +
            ` → .upstream-docs/${platform}/report.md\n`,
        )
      }
    } finally {
      await closeRenderer()
    }
    githubOutput({
      complete: String(results.every((result) => result.complete)),
      lifecycle_complete: String(results.every((result) => result.lifecycleComplete)),
      errors: String(results.reduce((sum, result) => sum + result.errors, 0)),
    })
    return results.every((result) => result.complete) ? 0 : 1
  }
  process.stderr.write(
    '用法：cli.ts coverage | audit [--platform <key>]... [--apply] [--changes] [--offline] [--skeleton <id>]... [--today YYYY-MM-DD]\n',
  )
  return 2
}

process.exitCode = await main(process.argv.slice(2))
