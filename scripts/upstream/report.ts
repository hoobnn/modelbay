/** 完整对账报告和分别用于草稿 PR、平台提醒、新模型汇总的 Markdown。 */
import {
  isPlanChannel,
  type Gap,
  type LifecycleGap,
  type UndeclaredGap,
  type UnlistedGap,
} from './audit'

export interface PageStatus {
  url: string
  role: string
  method?: string
  file?: string
  error?: string
  /** 公告正文里的图片数，图里的清单抽取不到。 */
  images?: number
}

export interface ReportInput {
  platform: string
  gaps: Gap[]
  pages: PageStatus[]
  complete: boolean
  lifecycleComplete?: boolean
  /** 已写进声明文件的生命周期补丁。 */
  applied: string[]
  /** 用 --skeleton 点名的未声明模型的骨架：`渠道\nid` → TS 源码。 */
  skeletons: Map<string, string>
}

function clip(line: string): string {
  const flat = line.replace(/\s+/g, ' ')
  return flat.length > 200 ? `${flat.slice(0, 197)}…` : flat
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|')
}

function lifecycleSection(
  gaps: LifecycleGap[],
  applied: string[],
  lifecycleComplete: boolean,
): string[] {
  if (gaps.length === 0) return []
  const out = ['### 生命周期待更新', '']
  out.push(
    lifecycleComplete
      ? applied.length > 0
        ? '补丁已写进声明文件，合并前逐条对照原文核对日期和状态。'
        : '在线取得全部模型清单与下线公告后，可用 `--apply` 写入声明文件。'
      : '下面是已取得页面的结果。补齐来源后再应用生命周期补丁。',
    '',
    '官方列表放在历史 / 已下线小节的模型一律归档为 `retired`，不再支持。',
    '',
  )
  for (const gap of gaps) {
    const from = gap.current.sunsetOn
      ? `${gap.current.status}（${gap.current.sunsetOn}）`
      : gap.current.status
    const to = gap.proposed.sunsetOn
      ? `${gap.proposed.status}（${gap.proposed.sunsetOn}）`
      : gap.proposed.status
    out.push(`#### \`${gap.canonicalId}\`：${from} → ${to}`, '')
    out.push(`- 点名的 ID：${gap.ids.map((id) => `\`${id}\``).join('、')}`)
    if (gap.current.source) out.push(`- 当前声明的依据：${gap.current.source}`)
    for (const evidence of gap.evidence.slice(0, 3)) {
      const when = evidence.dates.length > 0 ? `，日期 ${evidence.dates.join(' / ')}` : ''
      out.push(`- [${evidence.section || evidence.url}](${evidence.url})${when}`)
      out.push(`  > ${clip(evidence.quote)}`)
    }
    out.push('')
  }
  return out
}

/** 共用声明里只有一个渠道下线，没有可直接应用的补丁，走平台 issue 提醒人工处理。 */
function channelSunsetSection(gaps: LifecycleGap[]): string[] {
  if (gaps.length === 0) return []
  const out = [
    '### 单个渠道下线',
    '',
    '声明还挂着其他渠道。即将下线的在渠道条目上写 `sunsetOn`，已下线的删掉渠道条目。',
    '',
  ]
  out.push('| 声明 | 渠道 | 渠道内 ID | 建议状态 | 官方来源 |', '| --- | --- | --- | --- | --- |')
  for (const { canonicalId, channel, ids, proposed } of gaps) {
    const status = proposed.sunsetOn
      ? `${proposed.status}（${proposed.sunsetOn}）`
      : proposed.status
    out.push(
      `| \`${canonicalId}\` | ${channel} | ${ids.map((id) => `\`${id}\``).join('、')} | ${status} | [公告](${proposed.source}) |`,
    )
  }
  out.push('')
  return out
}

function unlistedSection(gaps: UnlistedGap[]): string[] {
  if (gaps.length === 0) return []
  const out = ['### 官方清单中缺少已声明的型号', '']
  out.push(
    '请核实渠道 ID 和别名是否已改名或下线。套餐只查对应清单，Token Plan 还需核实 `teamOnly` 标记。非套餐渠道会同时查声明引用的来源页。',
    '',
  )
  out.push('| 声明 | 渠道 | 渠道内 ID | 查过的列表页 |', '| --- | --- | --- | --- |')
  for (const gap of gaps) {
    const pages = gap.pages.map((url, index) => `[${index + 1}](${url})`).join(' ')
    out.push(`| \`${gap.canonicalId}\` | ${gap.channel} | \`${gap.id}\` | ${pages} |`)
  }
  out.push('')
  return out
}

function undeclaredSection(gaps: UndeclaredGap[], skeletons: Map<string, string>): string[] {
  if (gaps.length === 0) return []
  const out = ['## 官方 → 声明', '']
  out.push(
    `官方列表页上有 ${gaps.length} 个模型 ID 缺少对应声明。Token Plan 请先检查已有模型的渠道和团队版标记。要新增模型，用 \`--skeleton <id>\` 重跑生成声明骨架，照原文补齐能力、上下限和默认值。其他渠道决定不接的，加进 \`scripts/upstream/sources.ts\` 的 \`skipped\` 并写明原因。`,
    '',
  )
  for (const gap of gaps) {
    const code = skeletons.get(`${gap.channel}\n${gap.id}`)
    if (!code) continue
    out.push(`### \`${gap.id}\`（${gap.channel}）`, '')
    out.push(`- 出处：[${gap.evidence.section || gap.evidence.url}](${gap.evidence.url})`)
    out.push(`  > ${clip(gap.evidence.quote)}`, '')
    out.push('```ts', code.trimEnd(), '```', '')
  }
  out.push('<details>', `<summary>未声明的 ID（${gaps.length} 个）</summary>`, '')
  out.push(...candidateTable(gaps), '', '</details>', '')
  return out
}

function candidateTable(gaps: UndeclaredGap[]): string[] {
  const out = ['| 渠道 | ID | 猜测能力 | 官方来源 |', '| --- | --- | --- | --- |']
  for (const gap of gaps) {
    const source = `[${escapeCell(gap.evidence.section || '模型清单')}](${gap.evidence.url})`
    out.push(`| ${gap.channel} | \`${gap.id}\` | ${gap.capability ?? ''} | ${source} |`)
  }
  return out
}

function pagesSection(pages: PageStatus[]): string[] {
  const out = ['## 抓取情况', '', '| 页面 | 角色 | 方式 |', '| --- | --- | --- |']
  for (const page of pages) {
    const how = page.error ? `**失败**：${escapeCell(page.error)}` : (page.method ?? '')
    const note = page.images ? `（含 ${page.images} 张图片，需人工看）` : ''
    out.push(`| ${page.url} | ${page.role} | ${how}${note} |`)
  }
  out.push('')
  return out
}

/** 每个差距只通知一次。抓取方式、页面顺序和其他类别的变化不应触发 issue 更新。 */
export function renderNotifications(input: ReportInput) {
  const plans: UndeclaredGap[] = []
  const ordinary: UndeclaredGap[] = []
  const missing: UnlistedGap[] = []
  const lifecycle: LifecycleGap[] = []
  const partial: LifecycleGap[] = []
  for (const gap of input.gaps) {
    if (gap.kind === 'lifecycle') (gap.channel ? partial : lifecycle).push(gap)
    else if (gap.kind === 'unlisted') missing.push(gap)
    else if (isPlanChannel(gap.channel)) plans.push(gap)
    else ordinary.push(gap)
  }

  const byId = (a: UndeclaredGap | UnlistedGap, b: UndeclaredGap | UnlistedGap) =>
    a.channel.localeCompare(b.channel) || a.id.localeCompare(b.id)
  // 同一按量 ID 已有退役补丁时，目录缺失不再重复提醒。套餐权益仍须单独核对。
  const unresolved = missing.filter(
    (gap) =>
      isPlanChannel(gap.channel) ||
      !lifecycle.some(
        (change) =>
          change.proposed.status === 'retired' &&
          change.canonicalId === gap.canonicalId &&
          change.ids.some((id) => id.toLowerCase() === gap.id.toLowerCase()),
      ),
  )
  const daily = [...channelSunsetSection(partial), ...unlistedSection(unresolved.sort(byId))]
  if (plans.length) {
    daily.push(
      '### 套餐清单有新增',
      '',
      '请核对渠道声明和团队版标记。',
      '',
      ...candidateTable(plans.sort(byId)),
    )
  }
  return {
    lifecycle: lifecycleSection(
      lifecycle,
      input.applied,
      input.lifecycleComplete ?? input.complete,
    ).join('\n'),
    daily: daily.join('\n').trimEnd(),
    digest: ordinary.length
      ? [`### ${input.platform}`, '', ...candidateTable(ordinary.sort(byId))].join('\n')
      : '',
  }
}

export function renderReport(input: ReportInput): string {
  const by = <K extends Gap['kind']>(kind: K) =>
    input.gaps.filter((gap): gap is Extract<Gap, { kind: K }> => gap.kind === kind)
  const lifecycle = by('lifecycle')
  const unlisted = by('unlisted')
  const undeclared = by('undeclared')
  const failed = input.pages.filter((page) => page.error)

  const out = [`# 上游文档对账：${input.platform}`, '']
  out.push(
    '由 `pnpm upstream:audit` 生成，对照官方文档和模型声明。',
    '',
    input.complete
      ? '本次对账已取得全部计划来源。'
      : '本次对账不完整。以下是已取得来源的结果，待补齐页面后再确认其余模型。',
    '',
    '| 项 | 数量 |',
    '| --- | --- |',
    `| 生命周期待更新 | ${lifecycle.length} |`,
    `| 官方列表和来源页里都找不到 | ${unlisted.length} |`,
    `| 官方有、尚未声明 | ${undeclared.length} |`,
    `| 抓取失败 | ${failed.length} |`,
    '',
  )
  out.push('## 声明 → 官方', '')
  if (lifecycle.length === 0 && unlisted.length === 0) {
    out.push(input.complete ? '声明侧未发现差距。' : '已取得来源中的声明侧未检出差距。', '')
  }
  out.push(
    ...lifecycleSection(
      lifecycle.filter((gap) => !gap.channel),
      input.applied,
      input.lifecycleComplete ?? input.complete,
    ),
    ...channelSunsetSection(lifecycle.filter((gap) => gap.channel)),
    ...unlistedSection(unlisted),
    ...undeclaredSection(undeclared, input.skeletons),
    ...pagesSection(input.pages),
  )
  return `${out.join('\n').trimEnd()}\n`
}
