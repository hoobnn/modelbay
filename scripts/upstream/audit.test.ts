import { describe, expect, it } from 'vite-plus/test'
import {
  audit,
  type AuditInput,
  type DeclaredModel,
  guessCapability,
  isCandidateId,
  linkIds,
  productVersionId,
  stem,
  type LifecycleGap,
  type Snapshot,
} from './audit'
import { patchLifecycle, skeleton, toDeclared, loadDeclarations } from './declarations'
import { dates, normalizeSnapshot, parseRows, plainText, tokens } from './markdown'
import { renderNotifications, renderReport } from './report'
import { SOURCES } from './sources'

const TODAY = '2026-11-05'

function model(id: string, extra: Partial<DeclaredModel> = {}): DeclaredModel {
  return {
    canonicalId: `v/${id}`,
    id,
    title: id,
    capabilities: ['text.chat'],
    channels: [{ channel: 'c', id }],
    aliases: [],
    status: 'active',
    sources: [],
    ...extra,
  }
}

function run(snapshots: Snapshot[], declared: DeclaredModel[], extra: Partial<AuditInput> = {}) {
  return audit({ platform: 'p', today: TODAY, snapshots, declared, ...extra })
}

describe('Token Plan 套餐清单', () => {
  const personal: Snapshot = {
    role: 'list',
    channel: 'qwen-plan',
    planTier: 'personal',
    url: 'personal',
    markdown: [
      '## <span id="support" /> 支持的模型',
      '### 对话',
      '<table><tr><th>模型 ID（Model ID）</th><th>模型能力</th></tr>',
      '<tr><td><p>auto</p></td><td>对话</td></tr>',
      '<tr><td><code>MiniMax-M2.5</code></td><td>对话</td></tr></table>',
      '## 支持的模型内置工具',
      '| 模型 | 工具 |',
      '|---|---|',
      '| other-1 | tool |',
    ].join('\n'),
  }
  const team: Snapshot = {
    role: 'list',
    channel: 'qwen-plan',
    planTier: 'team',
    url: 'team',
    markdown: [
      '## 支持的模型',
      '| 品牌 | 模型 | 模型能力 |',
      '| - | - | - |',
      '| A | `auto` | 对话 |',
      '| M | MiniMax-M2.5 | 对话 |',
      '| B | glm-5 | 对话 |',
    ].join('\n'),
  }
  const plan = (id: string, teamOnly = false) =>
    model(id, {
      channels: [{ channel: 'qwen-plan', id, ...(teamOnly ? { teamOnly: true } : {}) }],
      sources: ['team'],
    })

  it('同一版本逐字匹配，不用按量 ID、其他套餐、大小写不同的声明或跳过清单补位', () => {
    const gaps = run(
      [personal, team],
      [
        model('auto', { channels: [{ channel: 'bailian-plan', id: 'auto' }] }),
        model('MiniMax-M2.5'),
        plan('minimax-m2.5'),
        plan('glm-5', true),
      ],
      { skipped: ['auto'] },
    )
    expect(gaps).toMatchObject([
      { kind: 'unlisted', id: 'minimax-m2.5', pages: ['personal'] },
      { kind: 'unlisted', id: 'minimax-m2.5', pages: ['team'] },
      { kind: 'undeclared', channel: 'qwen-plan', id: 'auto', evidence: { url: 'personal' } },
      { kind: 'undeclared', channel: 'qwen-plan', id: 'MiniMax-M2.5' },
    ])
  })

  it('团队版有记录不能证明个人版可用，团队版专属标记双向核对', () => {
    const declared = [plan('auto'), plan('MiniMax-M2.5')]
    expect(run([personal, team], [...declared, plan('glm-5', true)])).toEqual([])
    expect(run([personal, team], [...declared, plan('glm-5')])).toMatchObject([
      { kind: 'unlisted', id: 'glm-5', pages: ['personal'] },
    ])
    expect(
      run([personal, team], [plan('auto', true), declared[1]!, plan('glm-5', true)]),
    ).toMatchObject([{ kind: 'undeclared', id: 'auto', evidence: { url: 'personal' } }])
  })
})

describe('markdown', () => {
  it('组件标签的 title 属性保留下来（百炼总览页的卡片）', () => {
    const card =
      '<Card title="qwen4-max-preview" icon="https://x/y.svg" href="/zh/model-studio/token-plan">'
    expect(tokens(card)).toEqual(['qwen4-max-preview'])
    expect(plainText('<span id="a1" /> 文本')).toBe('文本')
  })

  it('表格行带表头和标题路径，转义的竖线留在单元格里', () => {
    const rows = parseRows(
      [
        '# 一',
        '## 二',
        '',
        '| ID | 说明 |',
        '| --- | --- |',
        '| `a-1` \\| `a-2` | x |',
        '',
        '正文',
      ].join('\n'),
    )
    expect(rows[0]).toMatchObject({ header: ['ID', '说明'], line: 6 })
    expect(rows[0]!.cells[0]).toContain('a-2')
    expect(rows[0]!.path.map((heading) => heading.text)).toEqual(['一', '二'])
    expect(rows[1]).toMatchObject({ cells: ['正文'], header: [] })
  })

  it('代码块里的内容不算行，四个反引号的代码块里可以嵌三个反引号的', () => {
    expect(parseRows('```\n| a | b |\n```\n')).toEqual([])
    const nested = parseRows('````yaml\n```json\n{}\n```\nx\n````\n正文')
    expect(nested.map((row) => row.raw)).toEqual(['正文'])
  })

  it('plainText 去掉转义、链接地址和标签', () => {
    expect(plainText('**doubao\\-seed\\-2\\-0** [x](https://a.com/y)<br>z')).toBe(
      'doubao-seed-2-0 x z',
    )
  })

  it('保留完整的厂商限定 ID，空格分隔的斜杠仍可列出多个 ID', () => {
    expect(tokens('用 antdigital/Ling-2.5 / gpt-6-luna。')).toEqual([
      'antdigital/Ling-2.5',
      'gpt-6-luna',
    ])
  })

  it('dates 认多种写法，不把模型 ID 里的日期后缀当日期', () => {
    expect(dates('2026\\-9\\-24 10:00、2026年10月10日、January 14, 2027、Apr 1, 2027')).toEqual([
      '2026-09-24',
      '2026-10-10',
      '2027-01-14',
      '2027-04-01',
    ])
    expect(dates('qwen3-tts-flash-2025-09-18')).toEqual([])
    expect(dates('14 January 2027')).toEqual(['2027-01-14'])
  })

  it('normalizeSnapshot 去 BOM、行尾空白和多余空行', () => {
    expect(normalizeSnapshot('﻿a  \r\n\n\n\nb')).toBe('a\n\nb\n')
  })

  it('linkIds 取链接路径最后一段', () => {
    expect(
      linkIds('[GPT-6 Luna](/api/docs/models/gpt-6-luna.md) [x](https://a.com/m?name=q#h)'),
    ).toEqual(['gpt-6-luna', 'm'])
    expect(linkIds('[万相文生图 V2](/zh/model-studio/text-to-image-v2-api-reference)')).toEqual([])
  })
})

describe('生命周期', () => {
  it('百炼局部部署下线和推荐替换方案不影响仍在供应的套餐模型', () => {
    const notice: Snapshot = {
      url: 'https://www.aliyun.com/notice/118917',
      role: 'deprecation',
      contextDates: ['2027-03-01'],
      markdown: [
        '## 计划下线模型',
        '| 日期 | 模型 |',
        '|---|---|',
        '| 2027-03-01 | old-1、flash-2（仅美东（弗吉尼亚）的美国部署模式） |',
        '2. 以下模型仅美东（弗吉尼亚）地域的美国部署模式下线',
        '| 模型名称 | 推荐替换模型 |',
        '|---|---|',
        '| flash-2 | new-3 |',
        '推荐替换方案：',
        '推荐 new-3，性能比过去有所提升。',
        '## 其他下线计划',
        'old-4 将于 2027-03-01 停止服务。',
      ].join('\n'),
    }
    expect(
      run(
        [notice],
        ['old-1', 'flash-2', 'new-3', 'old-4'].map((id) => model(id)),
      ).map((gap) => gap.kind === 'lifecycle' && gap.canonicalId),
    ).toEqual(['v/old-1', 'v/old-4'])
  })

  it('只对照受影响的模型与停服日期，不把迁移建议、功能限制和通知日期当成模型下线', () => {
    const page: Snapshot = {
      url: 'https://x/deprecations',
      role: 'deprecation',
      markdown: [
        '# Deprecations',
        '## Upcoming deprecations',
        '| Shutdown date | Affected model | Recommended replacement | Notice date |',
        '| --- | --- | --- | --- |',
        '| Jan 6, 2027 | old-1 | new-2 | Aug 26, 2026 |',
        '| TBD | waiting-3 | new-2 | Oct 1, 2026 |',
        '## Feature and endpoint deprecations',
        '| Shutdown date | Affected feature or endpoint | Recommended replacement |',
        '| --- | --- | --- |',
        '| Feb 26, 2027 | /v1/audio/translations | /v1/realtime/translations |',
        '| Jan 11, 2027 | fast-4 with priority processing | standard processing |',
        '## Migration guidance',
        '- For `new-2`, check the API and model parameters.',
        '- For `new-5` or `new-6`, follow the migration quickstart.',
        '- Switch to `new-2` by Jan 6, 2027.',
        '## Other notes',
        'For `new-7`, see the model page.',
      ].join('\n'),
    }
    const declared = ['old-1', 'new-2', 'waiting-3', 'fast-4', 'new-5', 'new-6', 'new-7'].map(
      (id) => model(id),
    )
    expect(run([page], declared)).toMatchObject([
      {
        canonicalId: 'v/old-1',
        proposed: { status: 'sunsetting', sunsetOn: '2027-01-06' },
        evidence: [{ dates: ['2027-01-06'] }],
      },
    ])
  })

  it('仅借用本节的停服日期，同名小节、发布日期和其他批次的计划互不干扰', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: [
        '# 公告',
        '## 变更内容',
        '2027 年 03 月 01 日对下表中的模型进行下线处理。',
        '| 模型 | 替代模型 |',
        '| --- | --- |',
        '| old-1 | new-2 |',
        '## 变更内容',
        '发布时间 2026-11-01',
        '待定模型 waiting-3',
        '## 第一批',
        '### 下线计划',
        'EOS 2027-05-01',
        '## 第二批',
        '### 下线模型',
        'waiting-4',
      ].join('\n'),
    }
    expect(
      run([page], [model('old-1'), model('new-2'), model('waiting-3'), model('waiting-4')]),
    ).toMatchObject([{ canonicalId: 'v/old-1', proposed: { sunsetOn: '2027-03-01' } }])
  })

  it('套餐公告只核对套餐渠道，合并的下线计划沿用上一行，共用声明只提醒该渠道', () => {
    const plan = (id: string) => ({ channel: 'c-plan', id })
    const notice: Snapshot = {
      role: 'deprecation',
      channel: 'c-plan',
      url: 'plan-notice',
      markdown: [
        '# 2026.12.23 启动模型下线说明',
        '|模型 |下线计划 |建议迁移模型 |',
        '|---|---|---|',
        '|kimi\\-k2.8 |1. 停止对新用户提供服务：2026\\-12\\-23<br>2. 模型服务下线：2027\\-01\\-06 |kimi\\-k3.1 |',
        '|flash\\-4 ||flash\\-4.1 |',
        '|metered\\-1 ||flash\\-4.1 |',
        '|flash\\-4\\-dated ||flash\\-4.1 |',
      ].join('\n'),
    }
    const gaps = run(
      [notice],
      [
        model('kimi-k2.8', { channels: [plan('kimi-k2.8')] }),
        model('kimi-k3.1', { channels: [plan('kimi-k3.1')] }),
        model('flash-4', { channels: [{ channel: 'c', id: 'flash-4-ga' }, plan('flash-4')] }),
        model('metered-1'),
        model('flash-4-dated', {
          channels: [
            { channel: 'c', id: 'flash-4-dated-ga' },
            { ...plan('flash-4-dated'), sunsetOn: '2027-01-06' },
          ],
        }),
      ],
      { today: '2026-12-23' },
    )
    const proposed = { status: 'sunsetting', sunsetOn: '2027-01-06', source: 'plan-notice' }
    expect(gaps).toMatchObject([
      { kind: 'lifecycle', canonicalId: 'v/kimi-k2.8', proposed },
      { kind: 'lifecycle', canonicalId: 'v/flash-4', channel: 'c-plan', proposed },
    ])
    expect(gaps[0]).not.toHaveProperty('channel')
    const input = {
      platform: 'p',
      gaps,
      pages: [],
      complete: true,
      applied: [],
      skeletons: new Map(),
    }
    const { lifecycle, daily } = renderNotifications(input)
    expect(lifecycle).toContain('v/kimi-k2.8')
    expect(lifecycle).not.toContain('v/flash-4')
    expect(daily).toContain('| `v/flash-4` | c-plan | `flash-4` | sunsetting（2027-01-06） |')
  })

  it('公告只提到模型名或约定今天停服时，保留当天可用的可能', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: `- 请关注 \`undated-1\` 的迁移说明。\n- \`timed-2\` will be discontinued on ${TODAY} at 14:00 (UTC+8).`,
    }
    expect(run([page], [model('undated-1'), model('timed-2')])).toMatchObject([
      { canonicalId: 'v/timed-2', proposed: { status: 'sunsetting', sunsetOn: TODAY } },
    ])
  })

  it('用包含最终下线日期的页面作为补丁来源', () => {
    const notices = [
      { url: 'https://x/old', role: 'deprecation', markdown: '`old-1` EOS 2026-12-01' },
      { url: 'https://x/new', role: 'deprecation', markdown: '`old-1` EOS 2027-01-01' },
    ] satisfies Snapshot[]
    expect(run(notices, [model('old-1')])).toMatchObject([
      {
        proposed: { status: 'sunsetting', sunsetOn: '2027-01-01', source: 'https://x/new' },
        evidence: [{ url: 'https://x/new' }, { url: 'https://x/old' }],
      },
    ])
  })

  it('停止新购的模型保留现状，同批有 EOS 的模型按实际停服日期对账', () => {
    const notice: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: [
        '# 第十批模型下线说明',
        '## 下线计划',
        '| 节点 | 时间 |',
        '| --- | --- |',
        '| EOM 模型停止新购 | 2026-10-30 |',
        '| EOS 模型服务下线 | 2026-11-20 |',
        '## 下线模型',
        '',
        'embedding 模型仅有 EOM 阶段，不涉及 EOS 阶段。',
        '',
        '| 模型 ID | 建议迁移模型 |',
        '| --- | --- |',
        '| `embed-1` | `embed-2` |',
        '| `image-1` | `image-2` |',
        '',
        '| 模型 | 停止新购日期 |',
        '| --- | --- |',
        '| `old-1` | 2026-10-30 |',
      ].join('\n'),
    }
    expect(
      run(
        [notice],
        [model('embed-1', { capabilities: ['text.embed'] }), model('image-1'), model('old-1')],
      ),
    ).toMatchObject([
      { canonicalId: 'v/image-1', proposed: { status: 'sunsetting', sunsetOn: '2026-11-20' } },
    ])
  })
  it('公告表格行带日期：未到期为 sunsetting，替代列里的模型不算', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: [
        '| Shutdown date | Model | Recommended replacement |',
        '| --- | --- | --- |',
        '| Jan 6, 2027 | `old-1` | `new-2` |',
      ].join('\n'),
    }
    const gaps = run([page], [model('old-1'), model('new-2')])
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toMatchObject({
      kind: 'lifecycle',
      canonicalId: 'v/old-1',
      proposed: { status: 'sunsetting', sunsetOn: '2027-01-06', source: 'https://x/dep' },
    })
  })

  it('行里没有日期时用同一批次里的日期，已过期为 retired', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: [
        '# 第九批',
        '## 下线计划',
        '| 节点 | 时间 |',
        '| --- | --- |',
        '| EOS | 2026\\-9\\-21 |',
        '## 下线模型',
        '| 模型 ID | 建议迁移模型 |',
        '| --- | --- |',
        '| doubao\\-x\\-1 | doubao\\-y\\-2 |',
      ].join('\n'),
    }
    const gaps = run([page], [model('doubao-x-1'), model('doubao-y-2')])
    expect(gaps).toEqual([
      expect.objectContaining({
        canonicalId: 'v/doubao-x-1',
        proposed: { status: 'retired', source: 'https://x/dep' },
      }),
    ])
  })

  it('批次日期不含「注意」里单列给其他模型的日期', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: [
        '# 第十批',
        '## 下线计划',
        '| 节点 | 时间 |',
        '| --- | --- |',
        '| EOS | **2026\\-11\\-24 14:00**<br><br>* doubao\\-z\\-1 模型的 EOS 时间：2027\\-01\\-22 |',
        '## 下线模型',
        '| 模型 ID | 建议迁移模型 |',
        '| --- | --- |',
        '| doubao\\-z\\-1 `EOS 时间：2027-01-22` | doubao\\-y\\-2 |',
        '| doubao\\-x\\-1 | doubao\\-y\\-2 |',
      ].join('\n'),
    }
    const gaps = run([page], [model('doubao-x-1'), model('doubao-y-2')], {
      today: '2026-11-25',
    })
    expect(gaps).toEqual([
      expect.objectContaining({
        canonicalId: 'v/doubao-x-1',
        proposed: { status: 'retired', source: 'https://x/dep' },
      }),
    ])
  })

  it('跟进的公告用链接所在小节的日期', () => {
    const page: Snapshot = {
      url: 'https://x/notice/1',
      role: 'deprecation',
      contextDates: ['2027-01-19'],
      markdown: '下线模型：qwen-a-1',
    }
    const [gap] = run([page], [model('qwen-a-1')]) as LifecycleGap[]
    expect(gap!.proposed).toMatchObject({ status: 'sunsetting', sunsetOn: '2027-01-19' })
  })

  it('短分隔行保留状态列和替代列，混合栏目只归档明确下线的行', () => {
    const page: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '## 已下线与停开模型',
        '| 模型名称 | 状态 | 替代模型 |',
        '| :- | :-: | -: |',
        '| mx-1 | 已下线 | mx-4 |',
        '| mx-2 | 已下线 | |',
        '| mx-3 | 新用户停开（历史付费用户可用） | |',
        '| mx-5 | 新用户停开 | |',
      ].join('\n'),
    }
    expect(run([page], [model('mx-1'), model('mx-3')])).toEqual([
      expect.objectContaining({
        kind: 'lifecycle',
        canonicalId: 'v/mx-1',
        proposed: { status: 'retired', source: page.url },
      }),
      expect.objectContaining({ kind: 'undeclared', id: 'mx-5' }),
    ])
  })

  it('历史模型一律归档成 retired，未声明的历史模型不报', () => {
    const page: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '## 当前模型',
        '| 模型名称 | 状态 |',
        '| --- | --- |',
        '| mx-3 | 可用 |',
        '| mx-8 | 可用 |',
        '## 历史模型',
        '| 模型名称 | 状态 |',
        '| --- | --- |',
        '| mx-1 | 已下线 |',
        '| mx-2 | 可用 |',
        '| mx-3 | 可用 |',
        '| mx-9 | 已下线 |',
        '| mx-0 | 已下线 |',
      ].join('\n'),
    }
    const gaps = run(
      [page],
      [
        model('mx-1', { status: 'sunsetting' }),
        model('mx-2'),
        model('mx-3'),
        model('mx-0', { status: 'retired' }),
      ],
    ) as LifecycleGap[]
    expect(gaps.map((gap) => [gap.kind, gap.canonicalId, gap.proposed?.status])).toEqual([
      ['lifecycle', 'v/mx-1', 'retired'],
      ['lifecycle', 'v/mx-2', 'retired'],
      ['undeclared', undefined, undefined],
    ])
    expect(gaps[2]).toMatchObject({ id: 'mx-8' })
    expect(gaps[0]!.proposed.source).toBe('https://x/list')
  })

  it('替代列里的模型和其他渠道仍在当前小节的模型不归档', () => {
    const history: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '## 历史模型',
        '| 模型 | 推荐替代 |',
        '| --- | --- |',
        '| mx-old | mx-new |',
        '| mx-shared | |',
      ].join('\n'),
    }
    const other: Snapshot = {
      url: 'https://x/plan',
      role: 'list',
      channel: 'd',
      markdown: '## 当前模型\n\n- mx-shared',
    }
    const shared = model('mx-shared', {
      channels: [
        { channel: 'c', id: 'mx-shared' },
        { channel: 'd', id: 'mx-shared' },
      ],
    })
    const gaps = run([history, other], [model('mx-old'), model('mx-new'), shared])
    expect(gaps.filter((gap) => gap.kind === 'lifecycle').map((gap) => gap.canonicalId)).toEqual([
      'v/mx-old',
    ])
  })

  it('共用声明有渠道没抓到列表页时不归档', () => {
    const history: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '## 历史模型\n\n- mx-shared',
    }
    const shared = model('mx-shared', {
      channels: [
        { channel: 'c', id: 'mx-shared' },
        { channel: 'd', id: 'mx-shared' },
      ],
    })
    expect(run([history], [shared]).some((gap) => gap.kind === 'lifecycle')).toBe(false)
  })

  it('历史小节的归档覆盖公告推算的 sunsetting', () => {
    const notice: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: '| 模型 | 下线日期 |\n| --- | --- |\n| m-1 | 2099-01-01 |',
    }
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '## 历史模型\n\n- m-1',
    }
    const gaps = run([notice, list], [model('m-1')]) as LifecycleGap[]
    expect(gaps).toHaveLength(1)
    expect(gaps[0]!.proposed).toEqual({ status: 'retired', source: 'https://x/list' })
  })

  it('状态一致时不报', () => {
    const page: Snapshot = {
      url: 'https://x/dep',
      role: 'deprecation',
      markdown: '| Date | Model |\n| --- | --- |\n| Jan 6, 2027 | `a-1` |',
    }
    const sunsetting = model('a-1', { status: 'sunsetting', sunsetOn: '2027-01-06' })
    expect(run([page], [sunsetting])).toEqual([])
    expect(run([page], [model('a-1', { status: 'retired' })])).toEqual([])
  })
})

describe('列表对账', () => {
  it('方舟套餐新增和移除同名按量型号时，按量声明和接口示例都不能替套餐作证', () => {
    const plan: Snapshot = { url: 'plan', role: 'list', channel: 'ark-plan', markdown: 'model-1' }
    const reference: Snapshot = { url: 'api', role: 'reference', markdown: 'model-2' }
    const gaps = run(
      [plan, reference],
      [
        model('model-1', { channels: [{ channel: 'ark', id: 'model-1' }] }),
        model('model-2', {
          channels: [{ channel: 'ark-plan', id: 'model-2' }],
          sources: ['api'],
        }),
      ],
    )
    expect(gaps).toMatchObject([
      { kind: 'unlisted', channel: 'ark-plan', id: 'model-2' },
      { kind: 'undeclared', channel: 'ark-plan', id: 'model-1' },
    ])
  })

  const list: Snapshot = {
    url: 'https://x/list',
    role: 'list',
    channel: 'c',
    markdown: [
      '## 图片生成',
      '| 模型 | 说明 |',
      '| --- | --- |',
      '| doubao-img-2 | 新 |',
      '| doubao-img-1 | 旧 |',
      '| doubao-img-3 | 不接 |',
      '| [Doubao Img](https://x/detail?name=doubao-img-9) | 链接参数不算 |',
    ].join('\n'),
  }

  it('找出未声明的 ID、列表里找不到的声明，unlisted、skipped 和已下线的跳过', () => {
    const gaps = run(
      [list],
      [
        model('doubao-img-1'),
        model('doubao-gone-1'),
        model('doubao-custom'),
        model('doubao-old-1', { status: 'retired' }),
      ],
      { unlisted: ['doubao-custom'], skipped: ['Doubao-Img-3'] },
    )
    expect(gaps).toContainEqual(
      expect.objectContaining({
        kind: 'undeclared',
        id: 'doubao-img-2',
        capability: 'image.generate',
      }),
    )
    expect(gaps.filter((gap) => gap.kind === 'unlisted')).toEqual([
      expect.objectContaining({ canonicalId: 'v/doubao-gone-1', channel: 'c' }),
    ])
    expect(gaps.some((gap) => gap.kind === 'undeclared' && gap.id === 'doubao-img-9')).toBe(false)
    expect(gaps.some((gap) => gap.kind === 'undeclared' && gap.id === 'doubao-img-3')).toBe(false)
  })

  it('列表页漏列、但声明自己的来源页写着它的 ID，不算缺失', () => {
    const ref: Snapshot = {
      url: 'https://x/api',
      role: 'reference',
      markdown: '````yaml\nenum: [doubao-gone-1]\n````',
    }
    const gaps = run([list, ref], [model('doubao-gone-1', { sources: ['https://x/api'] })])
    expect(gaps.some((gap) => gap.kind === 'unlisted')).toBe(false)
    const elsewhere = run([list, ref], [model('doubao-gone-1')])
    expect(elsewhere).toContainEqual(expect.objectContaining({ kind: 'unlisted' }))
  })

  it('别名出现在列表里也算列出', () => {
    const gaps = run(
      [list],
      [model('x-1', { channels: [{ channel: 'c', id: 'x-1' }], aliases: ['doubao-img-1'] })],
    )
    expect(gaps.some((gap) => gap.kind === 'unlisted')).toBe(false)
  })

  it('候选 ID 规则：前缀、数字、连接符，平台全小写时排除显示名', () => {
    const prefixes = new Set(['gpt', 'qwen'])
    expect(isCandidateId('gpt-6-luna', prefixes)).toBe(true)
    expect(isCandidateId('GPT-6', prefixes)).toBe(true)
    expect(isCandidateId('GPT-6', prefixes, true)).toBe(false)
    expect(isCandidateId('qwen-image', prefixes)).toBe(false)
    expect(isCandidateId('gpt-6.md', prefixes)).toBe(false)
    expect(isCandidateId('other-1', prefixes)).toBe(false)
  })

  it('模型 ID 列可发现全新系列，不把链接、说明或被排除的前缀当成型号', () => {
    const catalog: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '# 文本生成能力',
        '| **模型 ID（Model ID）** | 说明 |',
        '| --- | --- |',
        '| [coze-2-2-turbo-261215](/docs/page-3) | coze-2-guide |',
        '| `ignore-4` | 新 |',
        '| changelog-1.md | 参考 |',
        '| guide-2 说明 | 参考 |',
        '| future-model | 不带数字的新系列 |',
        '| future | 不带连字符的新系列 |',
        '',
        'coze-3-guide',
      ].join('\n'),
    }
    expect(run([catalog], [], { excludePrefixes: ['ignore'] })).toMatchObject([
      { kind: 'undeclared', id: 'coze-2-2-turbo-261215', capability: 'text.chat' },
      { kind: 'undeclared', id: 'future-model' },
      { kind: 'undeclared', id: 'future' },
    ])
  })

  it('HTML 表格按表头认模型 ID 列，合并单元格不错位，分组标题不算 ID', () => {
    const catalog: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '## 视频',
        '<table><tr><th>系列</th><th><p><strong>模型ID</strong></p></th><th>说明</th></tr>',
        '<tr><td rowspan="2">HappyWan</td><td><p><code>happywan</code></p></td><td>标准</td></tr>',
        '<tr><td><p>happywan-prime</p></td><td>优速</td></tr>',
        '<tr><td colSpan={3}><strong>Legacy</strong></td></tr></table>',
      ].join('\n'),
    }
    expect(run([catalog], []).map((gap) => 'id' in gap && gap.id)).toEqual([
      'happywan',
      'happywan-prime',
    ])
  })

  it('卡片标题和模型广场链接里的 ID 算候选，导航卡片不算', () => {
    const catalog: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '<Card title="happywan" href="https://x/cn-beijing/model/market/detail/happywan">',
        '<Card title="happyoyster-1.0-acting" href="/zh/happyoyster-1-0-acting">',
        '<Card title="quick-start" href="/zh/quick-start">',
      ].join('\n'),
    }
    expect(run([catalog], []).map((gap) => 'id' in gap && gap.id)).toEqual([
      'happywan',
      'happyoyster-1.0-acting',
    ])
  })

  it('只登记了套餐渠道的型号出现在按量目录时仍报未声明', () => {
    const catalog: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '| 模型 ID | 说明 |\n| --- | --- |\n| happywan | 视频 |',
    }
    const planOnly = model('happywan', { channels: [{ channel: 'c-plan', id: 'happywan' }] })
    expect(run([catalog], [planOnly])).toMatchObject([
      { kind: 'undeclared', channel: 'c', id: 'happywan' },
    ])
  })

  it('实时世界的录制视频不能作为普通视频生成的能力依据', () => {
    const rows = parseRows(
      '# 世界生成能力（beta）\n| 模型 ID | 输出 |\n| --- | --- |\n| seed-1 | 交互后录制视频 |',
    )
    expect(guessCapability(rows[0]!)).toBeUndefined()
  })

  it('实时双工语音的视频输入不推断为视频生成，普通视频模型仍可识别', () => {
    const rows = parseRows(
      [
        '- [GPT-Live-1.2](/api/docs/models/gpt-live-1.2.md): Full-duplex voice model with live video input.',
        '- [Video 1](/api/docs/models/video-1.md): Video generation model.',
      ].join('\n'),
    )
    expect(guessCapability(rows[0]!)).toBeUndefined()
    expect(guessCapability(rows[1]!)).toBe('video.generate')
  })

  it('厂商前缀写法（百炼的「厂商/模型」）也算候选 ID', () => {
    const prefixes = new Set(['kimi'])
    expect(isCandidateId('kimi/kimi-k3', prefixes)).toBe(true)
    // 前缀按开头纯字母段取，所以 hyper3d 要用 hyper 匹配
    expect(isCandidateId('hyper3d-gen2-260112', new Set(['hyper']))).toBe(true)
    expect(isCandidateId('hyper3d-gen2-260112', new Set(['hyper3d']))).toBe(false)
  })

  it('能力先看行本身，再看小节标题', () => {
    const [row] = parseRows(
      '## 向量与重排\n| 模型 | 说明 |\n| --- | --- |\n| qwen3-rerank | 文本重排 |',
    )
    expect(guessCapability(row!)).toBe('native:rerank')
    const [embed] = parseRows(
      '## 向量与重排\n| 模型 | 说明 |\n| --- | --- |\n| text-embedding-v4 | 通用 |',
    )
    expect(guessCapability(embed!)).toBe('text.embed')
  })
})

describe('补丁与报告', () => {
  const gap: LifecycleGap = {
    kind: 'lifecycle',
    canonicalId: 'v/m-1',
    ids: ['m-1'],
    current: { status: 'active', source: 'https://x/old' },
    proposed: { status: 'sunsetting', sunsetOn: '2027-01-06', source: 'https://x/dep' },
    evidence: [
      {
        url: 'https://x/dep',
        section: 'Dep',
        quote: '| Jan 6, 2027 | m-1 |',
        dates: ['2027-01-06'],
      },
    ],
  }

  it('patchLifecycle 只替换 lifecycle 块，附原文引用', () => {
    const source = [
      'export default {',
      "  id: 'm-1',",
      '  lifecycle: {',
      "    status: 'active',",
      "    source: { url: 'https://x/old', checkedAt: '2026-01-01' },",
      '  },',
      "  source: { url: 'https://x/old', checkedAt: '2026-01-01' },",
      '}',
    ].join('\n')
    const patched = patchLifecycle(source, gap, TODAY)
    expect(patched).toBe(
      [
        'export default {',
        "  id: 'm-1',",
        '  // 官方原文（2026-11-05）：| Jan 6, 2027 | m-1 |',
        '  lifecycle: {',
        "    status: 'sunsetting',",
        "    sunsetOn: '2027-01-06',",
        "    source: { url: 'https://x/dep', checkedAt: '2026-11-05' },",
        '  },',
        "  source: { url: 'https://x/old', checkedAt: '2026-01-01' },",
        '}',
      ].join('\n'),
    )
    expect(() => patchLifecycle('export default {}', gap, TODAY)).toThrow('lifecycle')
    expect(patchLifecycle(patched, gap, TODAY)).toBe(patched)
  })

  it('报告列出各类差距和抓取失败', () => {
    const report = renderReport({
      platform: 'p',
      complete: false,
      gaps: [gap],
      pages: [{ url: 'https://x/dep', role: 'deprecation', error: '超时' }],
      applied: [],
      skeletons: new Map(),
    })
    expect(report).toContain('`v/m-1`：active → sunsetting（2027-01-06）')
    expect(report).toContain('当前声明的依据：https://x/old')
    expect(report).toContain('**失败**：超时')
    expect(report).toContain('本次对账不完整')
  })

  it('带厂商前缀的骨架使用合法 canonicalId，并保留 API ID', () => {
    const modelSkeleton = skeleton(
      {
        kind: 'undeclared',
        channel: 'bailian',
        id: 'stepfun/step-6',
        evidence: {
          url: 'https://x/list',
          section: '文本生成',
          quote: 'stepfun/step-6',
          dates: [],
        },
      },
      'aliyun',
      TODAY,
    )
    expect(modelSkeleton).toContain("canonicalId: 'aliyun/step-6'")
    expect(modelSkeleton).toContain("channels: [{ channel: 'bailian', id: 'stepfun/step-6' }]")
  })

  it('没有差距时说明都对得上；点名的 ID 附骨架', () => {
    const report = renderReport({
      platform: 'p',
      complete: true,
      gaps: [],
      pages: [],
      applied: [],
      skeletons: new Map(),
    })
    expect(report).toContain('声明侧未发现差距。')
    expect(
      renderReport({
        platform: 'p',
        complete: false,
        gaps: [],
        pages: [],
        applied: [],
        skeletons: new Map(),
      }),
    ).toContain('已取得来源中的声明侧未检出差距。')
    const undeclared = renderReport({
      platform: 'p',
      complete: true,
      gaps: [
        {
          kind: 'undeclared',
          channel: 'c',
          id: 'm-9',
          evidence: { url: 'https://x/l', section: 'S', quote: 'm-9', dates: [] },
        },
      ],
      pages: [],
      applied: [],
      skeletons: new Map([['c\nm-9', 'export default {}']]),
    })
    expect(undeclared).toContain('```ts\nexport default {}\n```')
    expect(undeclared).toContain('未声明的 ID（1 个）')
  })
})

// ── 审计盲区补齐（2026-11-14） ──────────

describe('候选 ID 的数字规则', () => {
  it('默认要求带版本号，平台配置的 digitless 前缀放行', () => {
    const prefixes = new Set(['gpt'])
    expect(isCandidateId('gpt-6-astra', prefixes)).toBe(true)
    expect(isCandidateId('gpt-transcribe', prefixes)).toBe(false)
    expect(isCandidateId('gpt-transcribe', prefixes, false, new Set(['gpt']))).toBe(true)
  })

  it('不带数字且没放行前缀的记号不算候选', () => {
    expect(isCandidateId('text-generation-model', new Set(['text']))).toBe(false)
    expect(
      isCandidateId('text-generation-model', new Set(['text']), false, new Set(['text'])),
    ).toBe(true)
  })

  it('审计里按 digitless 前缀把无版本号的模型报成未声明', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '- [gpt-transcribe](/api/docs/models/gpt-transcribe.md)',
    }
    const without = run([list], [])
    expect(without).toHaveLength(0)
    const with_ = run([list], [], { prefixes: ['gpt'], digitless: ['gpt'] })
    expect(with_).toHaveLength(1)
    expect(with_[0]).toMatchObject({ kind: 'undeclared', id: 'gpt-transcribe' })
  })
})

describe('官方目录页写「产品名 + 版本」', () => {
  it('表头列名合成候选 ID', () => {
    expect(productVersionId('TTS 2.0')).toBe('tts-2.0')
    expect(productVersionId('Seed Audio 1.0')).toBe('seed-audio-1.0')
    expect(productVersionId('O2.0版本')).toBe('o-2.0')
    expect(productVersionId('gpt-6')).toBeUndefined()
    expect(productVersionId('全双工版本')).toBeUndefined()
    expect(productVersionId('模型名称')).toBeUndefined()
  })

  it('目录页以 API ID 为表头时，保留 ID 并识别同一表头中的新模型', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '类型 | `gpt-6` | `gpt-7`\n--- | --- | ---\n支持 | 是 | 是',
    }
    expect(run([list], [model('gpt-6')])).toMatchObject([
      { kind: 'undeclared', id: 'gpt-7', evidence: { quote: expect.stringContaining('gpt-7') } },
    ])
  })

  it('厂商限定 ID 不会重复计数，核实过的目录别名可作为已列出证据', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '- [`stepfun/step-5-preview`](/models/step-5-preview)\n- `step-6`',
    }
    const declared = model('stepfun/step-5-preview')
    expect(run([list], [declared], { prefixes: ['step'] })).toMatchObject([
      { kind: 'undeclared', id: 'step-6' },
    ])
    expect(
      run([{ ...list, markdown: '- `step-5-preview`' }], [declared], {
        prefixes: ['step'],
        catalogAliases: { c: { 'step-5-preview': 'stepfun/step-5-preview' } },
      }),
    ).toEqual([])
  })

  it('词干相同就当同一个模型（官方写产品名，声明写 API ID）', () => {
    expect(stem('seed-tts-2.0')).toBe('tts-2.0')
    expect(stem('tts-2.0')).toBe('2.0')
  })

  it('目录页只给产品名时，已声明的模型不报缺失也不报未声明', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: ['## 语音合成', '| 模型名称 | TTS 2.0 |', '| --- | --- |', '| 适用音色 | x |'].join(
        '\n',
      ),
    }
    const declared = model('seed-tts-2.0', { channels: [{ channel: 'c', id: 'seed-tts-2.0' }] })
    expect(run([list], [declared])).toEqual([])
  })

  it('目录页出现的新产品名报成未声明（用平台真实配置，不手填前缀）', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: [
        '## 语音合成',
        '| 模型名称 | TTS 3.0 | TTS 2.0 |',
        '| --- | --- | --- |',
        '| 支持场景 | 配音 | 声音复刻 |',
      ].join('\n'),
    }
    const config = SOURCES.find((item) => item.key === 'doubao-speech')
    const declared = model('seed-tts-2.0', { channels: [{ channel: 'c', id: 'seed-tts-2.0' }] })
    const gaps = run([list], [declared], {
      ...(config?.prefixes ? { prefixes: config.prefixes } : {}),
    })
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toMatchObject({ kind: 'undeclared', id: 'tts-3.0', capability: 'audio.speech' })
  })

  it('普通 ID 不做词干匹配：qwen4-max 已声明时，新出现的 qwen5-max 仍然报出', () => {
    const list: Snapshot = {
      url: 'https://x/list',
      role: 'list',
      channel: 'c',
      markdown: '## 文本生成\n\n- qwen4-max\n- qwen5-max',
    }
    const declared = model('qwen4-max', { channels: [{ channel: 'c', id: 'qwen4-max' }] })
    const gaps = run([list], [declared])
    expect(gaps).toHaveLength(1)
    expect(gaps[0]).toMatchObject({ kind: 'undeclared', id: 'qwen5-max' })
  })
})

describe('来源页抓取失败时不误报缺失', () => {
  const list: Snapshot = {
    url: 'https://x/list',
    role: 'list',
    channel: 'c',
    markdown: '## 其他\n\n- m-9',
  }
  const declared = model('m-1', {
    channels: [{ channel: 'c', id: 'm-1' }],
    sources: ['https://x/ref'],
  })
  it('来源页抓到了就正常判缺失', () => {
    // 来源页里写明了 m-1，算已列出
    const hit: Snapshot = { url: 'https://x/ref', role: 'reference', markdown: '- m-1' }
    expect(run([list, hit], [declared]).some((gap) => gap.kind === 'unlisted')).toBe(false)
    // 来源页里没有 m-1，报缺失
    const miss: Snapshot = { url: 'https://x/ref', role: 'reference', markdown: '- m-9' }
    expect(run([list, miss], [declared]).some((gap) => gap.kind === 'unlisted')).toBe(true)
  })
  it('来源页抓取失败就不报这一类差距', () => {
    const gaps = run([list], [declared], { failedUrls: ['https://x/ref'] })
    expect(gaps.some((gap) => gap.kind === 'unlisted')).toBe(false)
  })
})

it('升级公告只归档旧 ID，路由目标和系列简称不能触发下线', () => {
  const declared = loadDeclarations('bailian')
    .filter((m) => ['qwen4-max', 'qwen-image-3.0-pro'].includes(m.id))
    .map(toDeclared)
  expect(declared).toHaveLength(2)
  const gaps = run(
    [
      {
        role: 'deprecation',
        url: 'notice',
        markdown: [
          '2026年8月5日 qwen4-max-preview（请求自动路由至 qwen4-max）',
          '2026年8月5日 Qwen4-Max-Preview统一路由至Qwen4-Max正式版，您也可切换至Qwen4-Max正式版。',
          '2026年8月5日 qwen语音系列快照下线',
        ].join('\n'),
      },
    ],
    [...declared, model('qwen4-max-preview')],
  )
  expect(gaps.map((gap) => gap.kind === 'lifecycle' && gap.canonicalId)).toEqual([
    'v/qwen4-max-preview',
  ])
})
