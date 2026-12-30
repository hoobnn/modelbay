/**
 * 统一抽取与对账：输入「本次抓到的官方页面 + 已声明的模型」，输出差距列表。这里只有纯函数，不联网、不读写文件，
 * 测试直接喂 Markdown 字符串。
 *
 * 每次都拿本次抓到的官方原文和声明双向核对，不依赖任何保存下来的历史状态。
 *
 * 声明 → 官方：
 * - `lifecycle`：下线 / 弃用公告点名了我们的模型，而声明的生命周期对不上，附生成好的补丁；
 *   只出现在列表页历史 / 已下线小节的模型一律归档（`retired`），也走这一类；
 * - `unlisted`：渠道内 ID 和别名在该渠道的列表页、声明自己引用的来源页里都找不到。
 *
 * 官方 → 声明：
 * - `undeclared`：官方列表页当前小节里有、我们没声明的模型 ID。历史模型不再支持，不报；
 *   决定不接的型号可按 ID（`skipped`）或系列（`skippedFamilies`，仅非套餐渠道）跳过。
 */
import { dates, htmlTables, parseRows, plainText, type Row, tokens } from './markdown'

type PageRole = 'list' | 'deprecation' | 'reference'

export interface Snapshot {
  url: string
  role: PageRole
  channel?: string
  planTier?: 'personal' | 'team'
  markdown: string
  /** 跟进抓取的公告：链接所在小节标题里的日期。 */
  contextDates?: string[]
}

type LifecycleStatus = 'active' | 'superseded' | 'sunsetting' | 'closed-to-new-accounts' | 'retired'

export interface DeclaredModel {
  canonicalId: string
  id: string
  title: string
  capabilities: string[]
  channels: { channel: string; id: string; teamOnly?: true; sunsetOn?: string }[]
  /** 官方别名。调用方使用的简称不作为官方文档证据。 */
  aliases: string[]
  status: LifecycleStatus
  sunsetOn?: string
  /** 生命周期当前引用的来源。 */
  lifecycleSource?: string
  /** 声明引用的全部来源地址。 */
  sources: string[]
}

interface Evidence {
  url: string
  section: string
  quote: string
  dates: string[]
  /** 行里明确写了「已下线」之类的终态。 */
  retired?: boolean
}

export interface LifecycleGap {
  kind: 'lifecycle'
  canonicalId: string
  ids: string[]
  current: { status: LifecycleStatus; sunsetOn?: string; source?: string }
  proposed: { status: 'sunsetting' | 'retired'; sunsetOn?: string; source: string }
  evidence: Evidence[]
  /** 只有这个渠道下线，而声明还挂着其他渠道：改渠道条目，不能改整份生命周期。 */
  channel?: string
}

export interface UnlistedGap {
  kind: 'unlisted'
  canonicalId: string
  channel: string
  id: string
  pages: string[]
}

export interface UndeclaredGap {
  kind: 'undeclared'
  channel: string
  id: string
  capability?: string
  evidence: Evidence
}

export type Gap = LifecycleGap | UnlistedGap | UndeclaredGap

export interface AuditInput {
  platform: string
  today: string
  snapshots: Snapshot[]
  declared: DeclaredModel[]
  /** 额外的候选前缀与排除前缀，见 sources.ts。 */
  prefixes?: string[]
  excludePrefixes?: string[]
  /**
   * 模型 ID 不带版本号（数字）的前缀。默认候选规则要求 ID 带数字，免得把文档路径
   * 当成模型；有些平台的模型 ID 就是不带数字的（OpenAI 的 `gpt-transcribe`），
   * 在这里按前缀放行。
   */
  digitless?: string[]
  /**
   * 抓取失败的页面。某条声明的来源页在里面时，「官方列表和来源页里都找不到」
   * 判断不了，不报这一类差距（免得限流造成误报）。
   */
  failedUrls?: string[]
  /** 本来就不在官方列表和来源页里的渠道内 ID。 */
  unlisted?: string[]
  /** 官方列表页上有、决定不接的渠道内 ID。 */
  skipped?: string[]
  /** 非套餐渠道中明确不接的系列，完整匹配小写 ID。 */
  skippedFamilies?: RegExp[]
  /** 渠道 → 官方目录的展示写法 → 已声明的 API ID。 */
  catalogAliases?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** 表头里表示「替代 / 迁移目标」的列：这些列里出现的模型不是被下线的那个。 */
const REPLACEMENT_HEADER =
  /替代|替换|迁移|replacement|recommended|instead|alternative|substitute|successor/i

const RETIRED_STATUS = /^(?:retired|shut ?down|removed from the api|discontinued)$/i
const CONFIRMED_RETIREMENT =
  /已(?:经)?(?:下线|停止服务|停服|停用)|\b(?:already|(?:has|have) been|is|are|was|were)\s+(?:retired|shut ?down|removed from the api|discontinued)\b/i
const PURCHASE_END = /\bEOM\b|停止新购|停止新增接入点/i
const SERVICE_END = /\bEOS\b|服务下线|停止服务|停服|关停/i
const SHUTDOWN_COLUMN = /^(?:shutdown date|下线日期|下线时间|停止服务时间)$/i
const PLAN_COLUMN = /^下线计划$/
const FEATURE_COLUMN = /^affected (?:feature|endpoint)\b/i
const MIGRATION_GUIDE = /^(?:migration (?:guidance|guide)|迁移指南|迁移建议)$/i
const SCHEDULE = /下线|停止服务|停服|关停|\b(?:EOS|shut ?down|discontinued|retirement)\b/i
const EMBEDDING_PURCHASE_ONLY = /\bembedding\b|向量模型|嵌入模型/i
const EXPLICIT_NO_EOS = /(?:只|仅)(?:有|涉及)\s*EOM\b|不涉及\s*EOS\b/i

/** 列表页里表示「历史 / 旧版」的小节，表格行写着「已下线」也算。这类模型一律归档，不再支持。 */
const LEGACY_SECTION =
  /历史模型|历史版本|旧版|legacy|deprecated|previous (models|generation)|older models/i

const lower = (value: string) => value.toLowerCase()

/** 方舟 Agent Plan 等套餐目录没有个人版与团队版之分，仍按套餐渠道处理。 */
export function isPlanChannel(channel: string): boolean {
  return channel.endsWith('-plan')
}

function evidenceCells(row: Row): string[] {
  return row.cells.filter((_, index) => !REPLACEMENT_HEADER.test(row.header[index] ?? ''))
}

function relevantText(row: Row): string {
  return evidenceCells(row).join(' ')
}

function explicitlyRetired(row: Row): boolean {
  return evidenceCells(row).some((cell) => {
    const text = plainText(cell)
    return RETIRED_STATUS.test(text) || CONFIRMED_RETIREMENT.test(text)
  })
}

function sectionOf(row: Row): string {
  return row.path.map((heading) => heading.text).join(' › ')
}

function quoteOf(row: Row, label?: string): string {
  const text = plainText(label ? `${label} | ${row.raw}` : row.raw)
  return text.length > 240 ? `${text.slice(0, 237)}…` : text
}

/** 同一批下线的模型合并「下线计划」单元格，Markdown 里后面几行留空，沿用同表上一行。 */
function fillPlans(rows: Row[]): Row[] {
  let above: Row | undefined
  return rows.map((row) => {
    const column = row.header.findIndex((name) => PLAN_COLUMN.test(name))
    const plan = above?.header === row.header ? above.cells[column] : undefined
    if (column >= 0 && !row.cells[column] && plan) {
      const cells = row.cells.with(column, plan)
      row = { ...row, cells, raw: `| ${cells.join(' | ')} |` }
    }
    above = row
    return row
  })
}

function purchaseOnly(row: Row): boolean {
  const text = plainText(`${row.header.join(' ')} ${relevantText(row)}`)
  return PURCHASE_END.test(text) && !SERVICE_END.test(text)
}

/**
 * 只借用同一小节明确的停服时间。火山将同一批次的「下线计划」和「下线模型」分开，
 * 允许模型清单读取同一父标题下的计划。parseRows 保留标题对象，重名小节不会串用日期。
 *
 * 点名了某个模型的片段（按换行和 `<br>` 切分）里的日期只属于那个模型，不算批次日期：
 * 火山第十批在 EOS 格里用「注意」单列了 doubao-seed-2-0-pro-260215 的 2027-01-22，
 * 其他模型仍是批次的 2026-11-24。
 */
function scopeDates(rows: Row[], row: Row, isModelId: (token: string) => boolean): string[] {
  const section = row.path.at(-1)
  if (!section) return []
  const batch = section.text === '下线模型' ? row.path.at(-2) : undefined
  const local = new Set<string>()
  const plan = new Set<string>()
  for (const other of rows) {
    const heading = other.path.at(-1)
    const sameSection = heading === section
    if (!sameSection && !(batch && other.path.at(-2) === batch && heading?.text === '下线计划'))
      continue
    // 有独立停服日期列的表格只对本行有效，不能把某个接口或未知型号的日期借给其他行。
    if (other.header.some((name) => SHUTDOWN_COLUMN.test(name)) || purchaseOnly(other)) continue
    const text = relevantText(other)
    if (!SCHEDULE.test(plainText(text))) continue
    for (const segment of text.split(/<br\s*\/?>|\n/i)) {
      if (tokens(segment).some(isModelId)) continue
      for (const value of dates(segment)) (sameSection ? local : plan).add(value)
    }
  }
  const found = local.size > 0 ? local : plan
  return found.size === 1 ? [...found] : []
}

/**
 * 候选模型 ID 的前缀：已声明 ID 的首个字母段，加上配置里的额外前缀。
 *
 * 前缀只取开头那段连续字母，所以带数字的系列要写 `hyper` 而不是 `hyper3d`。
 */
function candidatePrefixes(input: AuditInput): Set<string> {
  const prefixes = new Set<string>(input.prefixes?.map(lower) ?? [])
  for (const model of input.declared) {
    for (const ref of model.channels) {
      const word = /^[a-z]+/.exec(lower(ref.id))?.[0]
      if (word && word.length >= 2) prefixes.add(word)
    }
  }
  for (const excluded of input.excludePrefixes ?? []) prefixes.delete(lower(excluded))
  return prefixes
}

const FILE_LIKE = /\.(md|png|jpe?g|gif|svg|html?|json|ya?ml|py|js|ts|mp[34]|wav|zip)$/i
const MODEL_ID_COLUMN = /^(?:模型\s*ID(?:\s*[(（]Model\s+ID[)）])?|Model\s+ID)$/i

/** 百炼模型广场的详情页地址，最后一段就是模型 ID。 */
const MODEL_DETAIL_LINK = /\/model\/market\/detail\/([A-Za-z0-9._-]+)/g

/** 目录页的模型卡片。标题带数字和连字符才算，普通导航卡片的标题不是 ID。 */
const MODEL_CARD = /<Card\b[^>]*?\stitle="(?=[^"]*\d)([a-z][a-z0-9._/]*-[a-z0-9._/-]*[a-z0-9])"/g

/** 套餐文档在同一节混用 HTML 和 Markdown 表格，仅取官方模型列，保留 ID 大小写。 */
export function planCatalog(markdown: string): Map<string, Row> {
  const models = new Map<string, Row>()
  for (const row of parseRows(htmlTables(markdown))) {
    if (!row.path.some((heading) => heading.text === '支持的模型')) continue
    const index = row.header.findIndex((name) => MODEL_ID_COLUMN.test(name) || name === '模型')
    if (index < 0) continue
    const id = plainText(row.cells[index] ?? '')
    if (/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(id)) models.set(id, row)
  }
  return models
}

/**
 * 官方明确当作模型 ID 写出来的名字：「模型 ID」列里的每一项，以及目录页的模型卡片和模型广场链接。
 * 这些位置不用猜，新系列的首个型号、不带数字或连字符的 ID（`happywan`）都直接算候选。
 */
function explicitIds(row: Row): Set<string> {
  const column = row.header.findIndex((name) => MODEL_ID_COLUMN.test(name))
  // 一格可以列多个 ID；夹着说明文字的整项不算
  const cell = column < 0 ? [] : (row.cells[column] ?? '').split(/<br\s*\/?>|<\/p>|[、，,；;]/i)
  // 横跨整行的分组标题（「Legacy」）展开后每格都相同，不是 ID
  if (row.cells.length > 1 && new Set(row.cells).size === 1) return new Set()
  const market = Array.from(row.raw.matchAll(MODEL_DETAIL_LINK), (match) => match[1]!)
  const cards = Array.from(row.raw.matchAll(MODEL_CARD), (match) => match[1]!)
  return new Set(
    [...cell.map(plainText), ...market, ...cards].filter(
      (id) => id.length <= 80 && /^[a-z][a-z0-9._/-]*[a-z0-9]$/i.test(id) && !FILE_LIKE.test(id),
    ),
  )
}

/**
 * 记号像不像模型 ID：含字母和连接符、前缀在候选前缀里、不是文件名。
 * 官方明确标出的模型 ID 不走这里，见 `explicitIds`。
 *
 * 默认要求带版本号（数字），免得把文档路径、栏目名当成模型；
 * 有些平台的模型 ID 不带数字（OpenAI 的 `gpt-transcribe`），由平台配置的
 * `digitless` 前缀单独放行。
 */
export function isCandidateId(
  token: string,
  prefixes: Set<string>,
  lowercaseOnly = false,
  digitless: Set<string> = new Set(),
): boolean {
  if (token.length < 4 || token.length > 80) return false
  if (!/^[a-z0-9](?:[a-z0-9._/-]*[a-z0-9])$/i.test(token)) return false
  if (lowercaseOnly && token !== lower(token)) return false
  if (!/[a-z]/i.test(token) || !/[-.]/.test(token)) return false
  if (FILE_LIKE.test(token)) return false
  const word = /^[a-z]+/.exec(lower(token))?.[0]
  if (word === undefined || !prefixes.has(word)) return false
  if (!/\d/.test(token) && !digitless.has(word)) return false
  return true
}

/**
 * 「产品名 + 版本号」形态：官方目录页常用它代替 API 模型 ID
 * （豆包语音的「TTS 2.0」「Seed Audio 1.0」，表格列头里就是这些）。
 */
const PRODUCT_VERSION = /^(.+?)\s+v?(\d+(?:\.\d+)*)\s*(?:版本)?$/i
const COMPACT_PRODUCT_VERSION = /^([a-z]+?)v?(\d+(?:\.\d+)*)\s*版本$/i

/** 产品名 + 版本号 → 一个像模型 ID 的候选（小写、空格转连字符）。 */
export function productVersionId(cell: string): string | undefined {
  const label = cell.trim()
  const match = PRODUCT_VERSION.exec(label) ?? COMPACT_PRODUCT_VERSION.exec(label)
  if (!match) return undefined
  const product = match[1]!.trim()
  // 产品名里至少要有一个字母，纯数字的是版本号本身
  if (!/[A-Za-z]/.test(product)) return undefined
  const name = product
    .toLowerCase()
    .replace(/[\s_/]+/g, '-')
    .replace(/[^a-z0-9.-]+/g, '')
  if (!name) return undefined
  return `${name}-${match[2]!.toLowerCase()}`
}

/**
 * 模型 ID 的词干：去掉开头那段厂商前缀。
 *
 * 官方目录页写「TTS 2.0」，API ID 写 `seed-tts-2.0`，两者只差这一段，
 * 词干相同就当同一个模型。
 */
export function stem(name: string): string {
  const parts = name.split('-')
  return parts.length > 1 ? parts.slice(1).join('-') : name
}

const CAPABILITY_HINTS: [RegExp, string][] = [
  [/rerank|重排/i, 'native:rerank'],
  [/向量|embedding/i, 'text.embed'],
  [/音乐|music/i, 'audio.music'],
  [/语音识别|录音文件识别|asr|transcri|speech[- ]to[- ]text/i, 'audio.transcribe'],
  [/声音复刻|复刻|voice clon/i, 'voice.clone'],
  [/语音合成|tts|text[- ]to[- ]speech|speech|配音/i, 'audio.speech'],
  [/视频|video/i, 'video.generate'],
  [/图片|图像|文生图|image/i, 'image.generate'],
  [/文本生成|语言模型|对话|深度思考|chat|text generation|reasoning|llm/i, 'text.chat'],
]

/** 从行文本、表头、所在小节由近到远猜能力，只用来填骨架，必须人工核对。 */
export function guessCapability(row: Row, label = ''): string | undefined {
  // 实时交互结束后的录制视频是会话产物，不能据此生成 video.generate 声明。
  if (row.path.some((heading) => /世界生成|world generation/i.test(heading.text))) return undefined
  // Live 模型介绍中的视频是实时语音对话的输入。新 ID 仍要报告，留给人工判定。
  const text = relevantText(row)
  if (/full[- ]duplex voice/i.test(text) && /video input/i.test(text)) return undefined
  const contexts = [
    label,
    text,
    row.header.join(' '),
    ...row.path.map((heading) => heading.text).reverse(),
  ]
  for (const context of contexts) {
    const hit = CAPABILITY_HINTS.find(([pattern]) => pattern.test(context))
    if (hit) return hit[1]
  }
  return undefined
}

/** 链接路径的最后一段（去掉 `.md`）：有的列表页只在链接里写模型 ID，比如 `/models/gpt-6-luna`。 */
export function linkIds(markdown: string): string[] {
  const found: string[] = []
  for (const match of markdown.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)) {
    const path = match[2]!.split(/[?#]/)[0]!.replace(/\/$/, '').replace(/\.md$/, '')
    const last = path.split('/').pop()
    // `-api-reference` 结尾的是接口文档页，不是模型
    if (!last || last.endsWith('-api-reference')) continue
    // 链接文字本身就是完整 ID 时以文字为准，路径只是它的短横线写法（百炼的 `wan2-7-t2v`）
    const text = plainText(match[1]!)
    const complete = /^[a-z0-9][a-z0-9._/-]*$/.test(text) && /[\d./-]/.test(text)
    const qualified = tokens(match[1]!).some((id) => lower(id).endsWith(`/${lower(last)}`))
    if (!qualified && !(complete && lower(text) !== lower(last))) found.push(last)
  }
  return found
}

/** 链接路径可补足展示名称中的 ID。已有完整限定 ID 时，保留它本身作为证据。 */
function documentIds(markdown: string): string[] {
  return [...tokens(markdown), ...linkIds(markdown)]
}

interface CatalogMention {
  id: string
  product?: boolean
  label?: string
}

function catalogMentions(
  row: Row,
  text: string,
  isModelId: (id: string) => boolean,
): CatalogMention[] {
  const names: CatalogMention[] = documentIds(text).map((id) => ({ id }))
  for (const cell of row.header) {
    if (REPLACEMENT_HEADER.test(cell)) continue
    if (isModelId(cell)) {
      names.push({ id: cell, label: cell })
    } else {
      const id = productVersionId(cell)
      if (id) names.push({ id, product: true, label: cell })
    }
  }
  return names
}

function proposedLifecycle(
  evidence: Evidence[],
  today: string,
): { proposed: LifecycleGap['proposed']; decisive: Evidence } | undefined {
  const explicit = evidence.find((item) => item.retired)
  if (explicit) return { proposed: { status: 'retired', source: explicit.url }, decisive: explicit }
  const dated = evidence.flatMap((item) => item.dates.map((date) => ({ date, item })))
  const latest = dated.sort((left, right) => right.date.localeCompare(left.date))[0]
  if (!latest) return undefined
  const { date, item } = latest
  const proposed: LifecycleGap['proposed'] =
    date >= today
      ? { status: 'sunsetting', sunsetOn: date, source: item.url }
      : { status: 'retired', source: item.url }
  return { proposed, decisive: item }
}

function needsLifecycleChange(
  model: DeclaredModel,
  proposed: { status: 'sunsetting' | 'retired'; sunsetOn?: string },
): boolean {
  if (model.status === 'retired') return false
  if (proposed.status === 'retired') return true
  if (model.status !== 'sunsetting') return true
  return model.sunsetOn !== proposed.sunsetOn
}

/** 共用声明里单个渠道的状态：写了渠道下线日期就按 sunsetting 比对。 */
function channelLifecycle(
  model: DeclaredModel,
  channel: string,
): Pick<DeclaredModel, 'status' | 'sunsetOn'> {
  const sunsetOn = model.channels.find((ref) => ref.channel === channel)?.sunsetOn
  return sunsetOn && model.status !== 'retired'
    ? { status: 'sunsetting', sunsetOn }
    : { status: model.status, sunsetOn: model.sunsetOn }
}

/** 主入口：抽取并对账一个平台。 */
export function audit(input: AuditInput): Gap[] {
  const gaps: Gap[] = []
  const prefixes = candidatePrefixes(input)
  const excluded = new Set((input.excludePrefixes ?? []).map(lower))
  const lowercaseOnly = input.declared.every((model) =>
    model.channels.every((ref) => ref.id === lower(ref.id)),
  )
  const unlisted = new Set((input.unlisted ?? []).map(lower))
  const skipped = new Set((input.skipped ?? []).map(lower))
  const skippedFamilies = input.skippedFamilies ?? []
  for (const pattern of skippedFamilies) {
    if (
      !pattern.source.startsWith('^') ||
      !pattern.source.endsWith('$') ||
      pattern.multiline ||
      pattern.global ||
      pattern.sticky
    ) {
      throw new Error(`skippedFamilies 需要 ^ 和 $ 锚定且不能使用 m、g、y 标志：${pattern}`)
    }
  }
  const digitless = new Set((input.digitless ?? []).map(lower))
  const failedUrls = new Set(input.failedUrls ?? [])
  const catalogAliases = new Map(
    Object.entries(input.catalogAliases ?? {}).map(([channel, aliases]) => [
      channel,
      new Map(Object.entries(aliases).map(([name, id]) => [lower(name), lower(id)])),
    ]),
  )

  // 已声明的名字 → 模型（渠道内 ID 和别名都算）
  const byName = new Map<string, DeclaredModel>()
  const byChannel = new Map<string, DeclaredModel>()
  for (const model of input.declared) {
    for (const ref of model.channels) {
      for (const name of [ref.id, ...model.aliases]) {
        byChannel.set(`${ref.channel}\n${lower(name)}`, model)
      }
    }
    for (const name of [...model.channels.map((ref) => ref.id), ...model.aliases]) {
      byName.set(lower(name), model)
    }
  }

  // 已声明模型的词干：官方目录页写「产品名 + 版本」时，与 API ID 只差厂商前缀那一段
  const declaredStems = new Set<string>()
  for (const model of input.declared) {
    for (const ref of model.channels) {
      for (const name of [ref.id, ...model.aliases]) declaredStems.add(stem(lower(name)))
    }
  }

  const parsed = input.snapshots.map((snapshot) => ({
    snapshot,
    rows:
      snapshot.role === 'reference' || snapshot.planTier
        ? []
        : snapshot.role === 'list'
          ? parseRows(htmlTables(snapshot.markdown))
          : fillPlans(parseRows(snapshot.markdown)),
  }))

  const isModelId = (token: string) =>
    byName.has(lower(token)) || isCandidateId(token, prefixes, lowercaseOnly, digitless)

  // 1. 下线 / 弃用公告点名的已声明模型。列表页上的历史模型在第 2 步一律归档。
  // 限定渠道的公告点到共用声明时单独成组，不与其他公告的日期混用。
  const mentions = new Map<
    string,
    { model: DeclaredModel; channel?: string; ids: Set<string>; evidence: Evidence[] }
  >()
  for (const { snapshot, rows } of parsed) {
    if (snapshot.role !== 'deprecation') continue
    const eomEmbeddingSections = new Set(
      rows
        .filter(
          (row) =>
            EMBEDDING_PURCHASE_ONLY.test(relevantText(row)) &&
            EXPLICIT_NO_EOS.test(relevantText(row)),
        )
        .map((row) => row.path.at(-1)),
    )
    // 有些公告用一行正文引出替换建议或地域限定表，作用域只延续到同节的后续正文或紧随的表格。
    let replacements: Row | undefined
    let regionalTable: Row | undefined
    for (const row of rows) {
      const section = row.path.at(-1)
      const line = plainText(row.raw)
      if (!row.header.length) {
        if (/^推荐替换方案[：:]?$/.test(line)) replacements = row
        regionalTable = /以下模型仅.+地域.+下线/.test(line) ? row : undefined
      }
      if (replacements && replacements.path.at(-1) !== section) replacements = undefined
      if (replacements && !row.header.length) continue
      if (regionalTable && regionalTable.path.at(-1) === section) continue
      if (purchaseOnly(row) || row.header.some((name) => FEATURE_COLUMN.test(name))) continue
      if (!row.header.length && row.path.some((heading) => MIGRATION_GUIDE.test(heading.text)))
        continue
      const text = relevantText(row)
      const named = new Map<DeclaredModel, Set<string>>()
      const retired = explicitlyRetired(row)
      const embeddingPurchaseOnly =
        !retired && !SERVICE_END.test(plainText(text)) && eomEmbeddingSections.has(row.path.at(-1))
      // 同一格或正文中的路由目标是承接流量的模型。保留原文用于日期和引用。
      const subjects = plainText(text)
        // 同一行可以同时列出全地域下线和仅限美国部署的模型，后者不应全局退役。
        .replace(/[a-z0-9][a-z0-9._/-]*\s*（仅[^、\n]+?部署模式）/gi, ' ')
        .replace(/(?:路由|切换|迁移)(?:至|到)\s*[a-z0-9][a-z0-9._/-]*/gi, ' ')
      for (const token of tokens(subjects)) {
        const model = snapshot.channel
          ? byChannel.get(`${snapshot.channel}\n${lower(token)}`)
          : byName.get(lower(token))
        if (!model) continue
        if (
          embeddingPurchaseOnly &&
          model.capabilities.some((capability) => capability.endsWith('.embed'))
        )
          continue
        const ids = named.get(model) ?? new Set()
        ids.add(token)
        named.set(model, ids)
      }
      if (named.size === 0) continue
      // 明列停服日期时只认该列。待定或空白不能用通知日期或其他行的时间补齐。
      const shutdown = row.header.findIndex((name) => SHUTDOWN_COLUMN.test(name))
      let found = dates(shutdown < 0 ? text : (row.cells[shutdown] ?? ''))
      if (found.length === 0 && shutdown < 0 && !retired) {
        found = snapshot.contextDates ?? []
        if (found.length === 0) found = scopeDates(rows, row, isModelId)
      }
      for (const [model, ids] of named) {
        const channel =
          snapshot.channel && model.channels.some((ref) => ref.channel !== snapshot.channel)
            ? snapshot.channel
            : undefined
        const key = `${channel ?? ''}\n${model.canonicalId}`
        const entry = mentions.get(key) ?? {
          model,
          ...(channel ? { channel } : {}),
          ids: new Set<string>(),
          evidence: [],
        }
        for (const id of ids) entry.ids.add(id)
        entry.evidence.push({
          url: snapshot.url,
          section: sectionOf(row),
          quote: quoteOf(row),
          dates: found,
          ...(retired ? { retired: true } : {}),
        })
        mentions.set(key, entry)
      }
    }
  }
  for (const { model, channel, ids, evidence } of mentions.values()) {
    const proposal = proposedLifecycle(evidence, input.today)
    if (!proposal) continue
    const { proposed, decisive } = proposal
    const scope = channel ? { ...model, ...channelLifecycle(model, channel) } : model
    if (!needsLifecycleChange(scope, proposed)) continue
    gaps.push({
      kind: 'lifecycle',
      canonicalId: model.canonicalId,
      ids: [...ids].sort(),
      current: {
        status: scope.status,
        ...(scope.sunsetOn ? { sunsetOn: scope.sunsetOn } : {}),
        ...(model.lifecycleSource ? { source: model.lifecycleSource } : {}),
      },
      proposed,
      evidence: [decisive, ...evidence.filter((entry) => entry !== decisive)],
      ...(channel ? { channel } : {}),
    })
  }

  // 2. 列表页：每个渠道的已列出名字、未声明的候选 ID
  const listedByChannel = new Map<
    string,
    { names: Set<string>; products: Set<string>; pages: string[] }
  >()
  const currentNames = new Set<string>()
  const legacyHits = new Map<string, { model: DeclaredModel; id: string; evidence: Evidence }>()
  const candidates = new Map<string, UndeclaredGap>()
  for (const { snapshot, rows } of parsed) {
    if (snapshot.role !== 'list' || !snapshot.channel) continue
    const channel = snapshot.channel
    if (snapshot.planTier) {
      // 同名按量模型、其他平台的套餐或 API 示例都不能证明这个版本有权调用。
      const actual = planCatalog(snapshot.markdown)
      const expected = new Map<string, DeclaredModel>()
      for (const model of input.declared) {
        for (const ref of model.channels) {
          if (ref.channel !== channel || (snapshot.planTier === 'personal' && ref.teamOnly))
            continue
          expected.set(ref.id, model)
        }
      }
      for (const [id, model] of expected) {
        if (model.status === 'retired' || actual.has(id)) continue
        gaps.push({
          kind: 'unlisted',
          canonicalId: model.canonicalId,
          channel,
          id,
          pages: [snapshot.url],
        })
      }
      const tier = snapshot.planTier === 'personal' ? '个人版' : '团队版'
      for (const [id, row] of actual) {
        const key = `${channel}\n${id}`
        if (expected.has(id) || candidates.has(key)) continue
        const capability = guessCapability(row)
        candidates.set(key, {
          kind: 'undeclared',
          channel,
          id,
          ...(capability ? { capability } : {}),
          evidence: {
            url: snapshot.url,
            section: `${tier} › ${sectionOf(row)}`,
            quote: quoteOf(row),
            dates: [],
          },
        })
      }
      continue
    }
    const aliases = catalogAliases.get(channel)
    const plan = isPlanChannel(channel)
    const families = plan ? [] : skippedFamilies
    const listed = listedByChannel.get(channel) ?? {
      names: new Set<string>(),
      products: new Set<string>(),
      pages: [],
    }
    listed.pages.push(snapshot.url)
    for (const row of rows) {
      const legacy =
        row.path.some((heading) => LEGACY_SECTION.test(heading.text)) ||
        (row.header.length > 0 && explicitlyRetired(row))
      const text = legacy ? relevantText(row) : row.raw
      const explicit = new Set(
        [...explicitIds(row)]
          .map(lower)
          .filter((id) => !excluded.has(/^[a-z]+/.exec(id)?.[0] ?? '')),
      )
      for (const { id, product, label } of catalogMentions(row, text, isModelId)) {
        const name = lower(id)
        const target = aliases?.get(name)
        const listedName = target && byChannel.has(`${channel}\n${target}`) ? target : name
        // 逐渠道核对：同一个型号可能只登记了套餐或只登记了按量，另一个渠道的声明不能作证。
        const model = byChannel.get(`${channel}\n${listedName}`)
        if (legacy) {
          if (model && !legacyHits.has(`${channel}\n${model.canonicalId}`)) {
            legacyHits.set(`${channel}\n${model.canonicalId}`, {
              model,
              id,
              evidence: {
                url: snapshot.url,
                section: sectionOf(row),
                quote: quoteOf(row, label),
                dates: [],
              },
            })
          }
        } else {
          currentNames.add(`${channel}\n${listedName}`)
        }
        listed.names.add(listedName)
        if (product) listed.products.add(name)
        const key = `${channel}\n${name}`
        if (
          legacy ||
          model ||
          (product && declaredStems.has(name)) ||
          skipped.has(name) ||
          candidates.has(key) ||
          !(
            (explicit.has(name) && !(lowercaseOnly && id !== name)) ||
            isCandidateId(id, prefixes, lowercaseOnly, digitless)
          ) ||
          // 顶层有 | 时，首尾锚点可能只约束其中一个分支，仍须核对完整匹配。
          families.some((pattern) => pattern.exec(name)?.[0] === name)
        ) {
          continue
        }
        const capability = guessCapability(row, label)
        candidates.set(key, {
          kind: 'undeclared',
          channel,
          id,
          ...(capability ? { capability } : {}),
          evidence: {
            url: snapshot.url,
            section: sectionOf(row),
            quote: quoteOf(row, label),
            dates: [],
          },
        })
      }
    }
    listedByChannel.set(channel, listed)
  }

  // 声明引用的来源页上出现的名字（含代码块里的 API 规格）：列表页漏列、但自己的 API 文档
  // 写明了的模型不算缺失
  const documents = new Map(input.snapshots.map(({ url, markdown }) => [url, markdown]))
  const namesByUrl = new Map<string, Set<string>>()
  function sourceContains(url: string, names: string[]): boolean {
    const markdown = documents.get(url)
    if (!markdown) return false
    let ids = namesByUrl.get(url)
    if (!ids) {
      ids = new Set(documentIds(markdown).map(lower))
      namesByUrl.set(url, ids)
    }
    return names.some((name) => ids.has(name))
  }

  for (const model of input.declared) {
    if (model.status === 'retired') continue
    // 来源页没抓到时判断不了它在不在官方文档里，别当成缺失
    if (model.sources.some((url) => failedUrls.has(url))) continue
    for (const ref of model.channels) {
      const listed = listedByChannel.get(ref.channel)
      if (!listed || unlisted.has(lower(ref.id))) continue
      const names = [ref.id, ...model.aliases].map(lower)
      // 官方目录页写「产品名 + 版本」（TTS 2.0）而 API ID 是 seed-tts-2.0 时，
      // 词干只和表头里的产品名比，不拿普通 ID 的后半段去撞（qwen4-max 与 qwen5-max 不是同一个）
      const stems = names.map(stem)
      const found =
        names.some((name) => listed.names.has(name)) ||
        stems.some((item) => listed.products.has(item)) ||
        (!isPlanChannel(ref.channel) && model.sources.some((url) => sourceContains(url, names)))
      if (found) continue
      gaps.push({
        kind: 'unlisted',
        canonicalId: model.canonicalId,
        channel: ref.channel,
        id: ref.id,
        pages: listed.pages,
      })
    }
  }
  // 历史模型一律归档：只出现在历史 / 已下线小节的已声明模型改成 retired，覆盖公告推算的状态
  const archived = new Map<DeclaredModel, LifecycleGap>()
  for (const [key, hit] of legacyHits) {
    const channel = key.split('\n')[0]!
    const model = hit.model
    if (model.status === 'retired') continue
    // 声明是整份归档的：任一渠道的当前小节还列着它，就不归档
    const names = [...model.channels.map((ref) => ref.id), ...model.aliases].map(lower)
    const channels = new Set([channel, ...model.channels.map((ref) => ref.channel)])
    // 有渠道没抓到列表页（抓取失败或没配置），判断不了它还在不在当前小节，先不归档
    if ([...channels].some((item) => !listedByChannel.has(item))) continue
    const current = [...channels].some((item) =>
      names.some((name) => currentNames.has(`${item}\n${name}`)),
    )
    if (current) continue
    const entry = archived.get(model)
    if (entry) {
      if (!entry.ids.includes(hit.id)) entry.ids.push(hit.id)
      entry.evidence.push(hit.evidence)
      continue
    }
    archived.set(model, {
      kind: 'lifecycle',
      canonicalId: model.canonicalId,
      ids: [hit.id],
      current: {
        status: model.status,
        ...(model.sunsetOn ? { sunsetOn: model.sunsetOn } : {}),
        ...(model.lifecycleSource ? { source: model.lifecycleSource } : {}),
      },
      proposed: { status: 'retired', source: hit.evidence.url },
      evidence: [hit.evidence],
    })
  }
  for (const [model, gap] of archived) {
    const index = gaps.findIndex(
      (other) => other.kind === 'lifecycle' && other.canonicalId === model.canonicalId,
    )
    if (index >= 0) gaps.splice(index, 1, gap)
    else gaps.push(gap)
  }
  gaps.push(...candidates.values())

  return gaps
}
