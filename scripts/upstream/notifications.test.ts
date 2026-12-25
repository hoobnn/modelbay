import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import { testDirectory } from '../../test/temp'
import type { Gap, UndeclaredGap } from './audit'
import { renderNotifications } from './report'
import { SOURCES } from './sources'
import { appendChanges, readNotification, syncIssue } from './sync-issue'

function candidate(channel: string, id: string): UndeclaredGap {
  return {
    kind: 'undeclared',
    channel,
    id,
    evidence: { url: 'https://example.com/catalog', section: '清单', quote: id, dates: [] },
  }
}

const notify = (gaps: Gap[]) =>
  renderNotifications({
    platform: 'p',
    gaps,
    complete: true,
    pages: [],
    applied: ['old.ts'],
    skeletons: new Map(),
  })

describe('上游文档通知', () => {
  it('混合差距分别进入草稿 PR、平台 issue 和新模型汇总，互不触发更新', () => {
    const lifecycle: Gap = {
      kind: 'lifecycle',
      canonicalId: 'p/old',
      ids: ['old'],
      current: { status: 'active' },
      proposed: { status: 'retired', source: 'notice' },
      evidence: [{ url: 'notice', section: '下线', quote: '已下线', dates: [] }],
    }
    const daily: Gap[] = [
      { kind: 'unlisted', canonicalId: 'p/gone', channel: 'p', id: 'gone', pages: ['list'] },
      ...['ark-plan', 'qwen-plan', 'bailian-plan'].map((channel) =>
        candidate(channel, 'plan-model'),
      ),
    ]
    const digest = [candidate('p', 'new-2'), candidate('p', 'new-1')]
    const result = notify([lifecycle, ...daily, ...digest])
    expect(result.lifecycle).toContain('已下线')
    expect(result.daily).toContain('p/gone')
    for (const channel of ['ark-plan', 'qwen-plan', 'bailian-plan'])
      expect(result.daily).toContain(channel)
    expect(result.digest).toContain('new-1')
    expect(result.digest).toContain('https://example.com/catalog')
    expect(result).toEqual({
      lifecycle: notify([lifecycle]).lifecycle,
      daily: notify(daily.toReversed()).daily,
      digest: notify(digest.toReversed()).digest,
    })
    expect(notify(digest).daily).toBe('')
    expect(notify([lifecycle, ...daily]).digest).toBe('')
    const missing: Gap = {
      kind: 'unlisted',
      canonicalId: 'p/old',
      id: 'old',
      channel: 'p',
      pages: ['list'],
    }
    expect(notify([lifecycle, missing]).daily).toBe('')
    expect(notify([lifecycle, { ...missing, channel: 'ark-plan' }]).daily).toContain('ark-plan')
    expect(
      notify([{ ...lifecycle, proposed: { status: 'sunsetting', source: 'notice' } }, missing])
        .daily,
    ).toContain('p/old')
  })

  it('只有所有平台的文件齐全才汇总，空文件和缺失文件有区别', () => {
    const dir = testDirectory()
    for (const { key } of SOURCES) {
      const path = join(dir, `upstream-docs-${key}`)
      mkdirSync(path)
      if (key !== 'ark') writeFileSync(join(path, 'digest.md'), key === 'openai' ? 'model-a' : '')
    }
    expect(() => readNotification(dir, '--digest')).toThrow('digest.md')
    const ark = join(dir, 'upstream-docs-ark', 'digest.md')
    writeFileSync(ark, 'model-b')
    const summary = readNotification(dir, '--digest')
    expect(summary.content).toContain('model-a')
    expect(summary.content).toContain('model-b')
    writeFileSync(ark, '')
    writeFileSync(join(dir, 'upstream-docs-openai', 'digest.md'), '')
    expect(readNotification(dir, '--digest').content).toBe('')
  })

  it('复用同名 issue，变化才提醒，清空只关闭对应 issue', () => {
    const notification = { title: '上游文档对账：新模型汇总', content: '第一批' }
    const issues = [{ number: 1, title: '上游文档对账：ark', body: '其他' }]
    const calls: string[] = []
    const run = (args: string[], input?: string) => {
      if (args[0] !== 'issue') return ''
      if (args[1] === 'list') return JSON.stringify(issues)
      calls.push(args[1] === 'create' ? 'create' : args.slice(1, 3).join(' '))
      if (args[1] === 'create')
        issues.push({ number: 2, title: notification.title, body: input!.replaceAll('\n', '\r\n') })
      return ''
    }
    syncIssue(notification, 'owner', run)
    syncIssue(notification, 'owner', run)
    syncIssue({ ...notification, content: '第二批' }, 'owner', run)
    syncIssue({ ...notification, content: '' }, 'owner', run)
    expect(calls).toEqual(['create', 'edit 2', 'comment 2', 'close 2'])
  })

  it('正文变更追加到同一个 issue，没有变更时不动它', () => {
    const issues: { number: number; title: string; body: string }[] = []
    const calls: string[] = []
    const run = (args: string[], input?: string) => {
      if (args[0] !== 'issue') return ''
      if (args[1] === 'list') return JSON.stringify(issues)
      calls.push(`${args[1]} ${input!.split('\n')[0]}`)
      if (args[1] === 'create')
        issues.push({ number: 3, title: args[args.indexOf('--title') + 1]!, body: input! })
      return ''
    }
    appendChanges('第一次', 'owner', run)
    appendChanges('第二次', 'owner', run)
    appendChanges('', 'owner', run)
    expect(calls).toEqual(['create 第一次', 'comment 第二次'])
  })
})
