import { describe, expect, it } from 'vite-plus/test'
import type { DeclaredModel } from './audit'
import { loadPages } from './capture'
import { compareCaptures, diffPage, nextBaseline, renderChanges } from './changes'
import type { CapturedPage, PageEntry } from './snapshots'

const url = 'https://example.com/api'
const page = (markdown: string, role: PageEntry['role'] = 'reference', at = url): CapturedPage => ({
  entry: { url: at, role },
  markdown,
})
const failed: CapturedPage = { entry: { url, role: 'reference' }, error: '超时' }
const model = { canonicalId: 'p/m', sources: [url] } as DeclaredModel

describe('官方文档正文比对', () => {
  it('报告参数变化所在的小节和引用该页的声明', () => {
    const before = '# 接口\n\n## 时长\n\n| 参数 | 上限 |\n| --- | --- |\n| duration | 10 |\n\n末尾'
    const changes = compareCaptures([page(before)], [page(before.replace('10', '15'))], [model])
    expect(changes.pages).toEqual([
      {
        url,
        canonicalIds: ['p/m'],
        hunks: [
          {
            section: '时长',
            lines: [
              { op: '+', text: '| duration | 15 |' },
              { op: '-', text: '| duration | 10 |' },
            ],
          },
        ],
      },
    ])
    const text = renderChanges('p', changes)
    expect(text).toContain('`p/m`')
    expect(text).toContain('@@ 时长 @@\n- | duration | 10 |\n+ | duration | 15 |')
  })

  it('空白、分隔行、图片签名和链接地址变化不算变更', () => {
    expect(
      diffPage(
        '# A\n\n![图](https://x.com/a.png?sign=1)\n|---|---|\n见 [文档](https://x.com/1)',
        '# A\n![图](https://x.com/a.png?sign=2)\n\n| --- | --- |\n见  [文档](https://x.com/2)',
      ),
    ).toEqual([])
  })

  it('抓取失败不算变更，基线沿用旧正文，恢复后仍能报出期间的变化', () => {
    const baseline = [page('旧')]
    expect(compareCaptures(baseline, [failed], [model])).toEqual({ pages: [], notices: [] })
    const kept = nextBaseline(baseline, [failed])
    expect(kept).toEqual(baseline)
    expect(compareCaptures(kept, [page('新')], [model]).pages).toHaveLength(1)
    expect(nextBaseline(baseline, [page('新')])).toEqual([page('新')])
    expect(nextBaseline([], [failed])).toEqual([])
  })

  it('新公告单独列出并提示图片，新增的参考页不提醒', () => {
    const notice = 'https://example.com/notice'
    const changes = compareCaptures(
      [page('索引', 'deprecation')],
      [
        page('索引', 'deprecation'),
        page('下线公告\n![图片](https://x.com/list.png)', 'deprecation', notice),
        page('参数', 'reference', 'https://example.com/new'),
      ],
      [],
    )
    expect(changes).toEqual({ pages: [], notices: [{ url: notice, images: 1 }] })
    expect(renderChanges('p', changes)).toContain(`${notice}（含 1 张图片`)
  })

  it('无变更输出空串，超长时截断行、行数和页面', () => {
    expect(renderChanges('p', { pages: [], notices: [] })).toBe('')
    const long = 'x'.repeat(1000)
    const changes = compareCaptures([page(`${long}旧`)], [page(`${long}新\n二\n三`)], [])
    const text = renderChanges('p', changes, { maxLines: 3 })
    expect(text).toMatch(/- …x+旧\n\+ …x+新/)
    expect(text).toContain('还有 2 行')
    const short = renderChanges('p', changes, { maxLength: 200 })
    expect(short).not.toContain('```diff')
    expect(short).toContain(`- ${url}`)
  })
})

describe('补抓', () => {
  it('只补抓失败的页面，仍失败时保留首次原因', async () => {
    const entries: PageEntry[] = ['a', 'b', 'c'].map((name) => ({
      url: `https://example.com/${name}`,
      role: 'reference',
    }))
    const retried: string[] = []
    const result = await loadPages(entries, {
      limit: 2,
      load: (entry) =>
        entry === entries[0] ? { entry, markdown: 'a' } : { entry, error: '首次失败' },
      retry: {
        delayMs: 0,
        load: (entry) => {
          retried.push(entry.url)
          return entry === entries[1] ? { entry, markdown: 'b' } : { entry, error: '再次失败' }
        },
      },
    })
    expect(retried).toEqual([entries[1]!.url, entries[2]!.url])
    expect(result.map((item) => item.markdown ?? item.error)).toEqual(['a', 'b', '首次失败'])
  })
})
