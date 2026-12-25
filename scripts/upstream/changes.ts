/**
 * 官方文档正文和上一次抓取结果逐行比对。模型清单和下线公告之外的变化（参数、上下限、默认值、
 * 支持的格式）没有通用的抽取规则，这里只指出哪一页的哪几行变了、影响哪些声明，由人核对。
 */
import { diff } from 'node:util'
import type { DeclaredModel } from './audit'
import { imageCount, plainText } from './markdown'
import type { CapturedPage } from './snapshots'

interface ChangedLine {
  op: '+' | '-'
  text: string
}

interface Hunk {
  section: string
  lines: ChangedLine[]
}

export interface PageChange {
  url: string
  hunks: Hunk[]
  /** 引用该页作为来源的声明。 */
  canonicalIds: string[]
}

export interface DocumentChanges {
  pages: PageChange[]
  /** 新跟进到的公告详情页。 */
  notices: { url: string; images: number }[]
}

interface Line {
  text: string
  section: string
}

/** 只留可读文本：图片签名、链接地址、空白和表格分隔行的变化都不算正文变更。 */
function readableLines(markdown: string): Line[] {
  const lines: Line[] = []
  let section = ''
  for (const raw of markdown.split('\n')) {
    if (/^[\s|:-]*$/.test(raw)) continue
    const text = plainText(raw)
    if (!text) continue
    if (/^#{1,6}\s/.test(raw)) section = text.replace(/^#+\s*/, '')
    lines.push({ text, section })
  }
  return lines
}

export function diffPage(before: string, after: string): Hunk[] {
  const old = readableLines(before)
  const current = readableLines(after)
  // node:util 的 diff 用 -1 表示只在第二个参数里、1 表示只在第一个参数里
  const entries = diff(
    current.map((line) => line.text),
    old.map((line) => line.text),
  )
  const hunks: Hunk[] = []
  let open = false
  let oldIndex = 0
  let currentIndex = 0
  for (const [op, text] of entries) {
    if (op === 0) {
      open = false
      oldIndex += 1
      currentIndex += 1
      continue
    }
    const line = op === 1 ? current[currentIndex++]! : old[oldIndex++]!
    if (!open) hunks.push({ section: line.section, lines: [] })
    open = true
    hunks.at(-1)!.lines.push({ op: op === 1 ? '+' : '-', text })
  }
  return hunks
}

export function compareCaptures(
  baseline: readonly CapturedPage[],
  captured: readonly CapturedPage[],
  declared: readonly DeclaredModel[],
): DocumentChanges {
  const previous = new Map(baseline.map((page) => [page.entry.url, page.markdown]))
  const pages: PageChange[] = []
  const notices: DocumentChanges['notices'] = []
  for (const { entry, markdown } of captured) {
    if (markdown === undefined) continue
    const before = previous.get(entry.url)
    if (before === undefined) {
      // 新增声明引用的来源页由写声明的人核对过，只提醒索引页新链到的公告
      if (entry.role === 'deprecation')
        notices.push({ url: entry.url, images: imageCount(markdown) })
      continue
    }
    const hunks = diffPage(before, markdown)
    if (hunks.length === 0) continue
    const canonicalIds = declared
      .filter((model) => model.sources.includes(entry.url))
      .map((model) => model.canonicalId)
    pages.push({ url: entry.url, hunks, canonicalIds: [...new Set(canonicalIds)].sort() })
  }
  return { pages, notices }
}

/** 下一次比对的基线：抓到的用新正文，没抓到的沿用旧正文，免得漏掉期间的变化。 */
export function nextBaseline(
  baseline: readonly CapturedPage[],
  captured: readonly CapturedPage[],
): CapturedPage[] {
  const previous = new Map(baseline.map((page) => [page.entry.url, page]))
  return captured.flatMap((page) => {
    const usable = page.markdown === undefined ? previous.get(page.entry.url) : page
    return usable?.markdown === undefined ? [] : [usable]
  })
}

const MAX_LINE = 300

/** 长行（多为宽表格）只留和对应行不同的那一段。 */
function clipAround(text: string, counterpart: string | undefined): string {
  if (text.length <= MAX_LINE) return text
  let same = 0
  if (counterpart) while (same < text.length && text[same] === counterpart[same]) same += 1
  const start = Math.max(0, Math.min(same - 80, text.length - MAX_LINE))
  const end = start + MAX_LINE
  return `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

function hunkLines({ section, lines }: Hunk): string[] {
  const removed = lines.filter((line) => line.op === '-')
  const added = lines.filter((line) => line.op === '+')
  const show = (own: ChangedLine[], other: ChangedLine[]) =>
    own.map(({ op, text }, index) => `${op} ${clipAround(text, other[index]?.text)}`)
  return [`@@ ${section || '开头'} @@`, ...show(removed, added), ...show(added, removed)]
}

function pageSection(change: PageChange, maxLines: number): string[] {
  const lines = change.hunks.flatMap(hunkLines)
  const ids = change.canonicalIds.map((id) => `\`${id}\``)
  const shown = ids.slice(0, 10).join('、') + (ids.length > 10 ? ` 等 ${ids.length} 个` : '')
  return [
    `#### ${change.url}`,
    '',
    ids.length ? `影响的声明：${shown}` : '目录页，没有声明直接引用。',
    '',
    '```diff',
    ...lines.slice(0, maxLines),
    '```',
    '',
    ...(lines.length > maxLines
      ? [`还有 ${lines.length - maxLines} 行，见运行附件里的 \`report.md\`。`, '']
      : []),
  ]
}

/** 没有变更时返回空串。通知要放进 GitHub 评论，用 `maxLength` 限制总长，超出的页面只列地址。 */
export function renderChanges(
  platform: string,
  { pages, notices }: DocumentChanges,
  { maxLines = Infinity, maxLength = Infinity } = {},
): string {
  if (pages.length === 0 && notices.length === 0) return ''
  const out = [`### 官方文档正文变更：${platform}`, '']
  if (notices.length > 0) {
    out.push('新公告：', '')
    for (const { url, images } of notices)
      out.push(`- ${url}${images ? `（含 ${images} 张图片，图里的内容要人工看）` : ''}`)
    out.push('')
  }
  let length = out.join('\n').length
  const omitted: string[] = []
  // 有声明引用的页面更可能要改代码，排在前面
  const ordered = pages.toSorted((a, b) => b.canonicalIds.length - a.canonicalIds.length)
  for (const page of ordered) {
    const section = pageSection(page, maxLines)
    const size = section.join('\n').length + 1
    if (length + size > maxLength) omitted.push(page.url)
    else {
      out.push(...section)
      length += size
    }
  }
  if (omitted.length > 0) {
    out.push('以下页面也有变更，内容见运行附件里的 `report.md`：', '')
    out.push(...omitted.map((url) => `- ${url}`))
  }
  return out.join('\n').trimEnd()
}
