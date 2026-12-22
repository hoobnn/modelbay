import { describe, expect, it } from 'vite-plus/test'
import { audit, type AuditInput, type DeclaredModel, type Snapshot } from './audit'
import { SOURCES } from './sources'

const openai = SOURCES.find((source) => source.key === 'openai')!
const input: AuditInput = {
  platform: 'openai',
  today: '2026-12-22',
  declared: [],
  snapshots: [],
  prefixes: ['gpt'],
  digitless: openai.digitless,
  skipped: openai.skipped,
  skippedFamilies: openai.skippedFamilies,
}

function model(id: string): DeclaredModel {
  return {
    canonicalId: `openai/${id}`,
    id,
    title: id,
    capabilities: ['text.chat'],
    channels: [{ channel: 'openai', id }],
    aliases: [],
    status: 'active',
    sources: [],
  }
}

function list(markdown: string, channel = 'openai'): Snapshot {
  return { url: channel, role: 'list', channel, markdown }
}

describe('未声明型号的系列过滤', () => {
  it('按小写 ID 跳过数字版本，精确名单仍有效，其他型号和新后缀仍上报', () => {
    const page = list(
      [
        'GPT-7 GPT-6.2-Cyber gpt-7-cyber gpt-live-2 gpt-realtime-3.1',
        'gpt-realtime-2.1-mini gpt-live-transcribe',
        'gpt-7-sol gpt-7-cyber-preview gpt-live-2-video gpt-realtime-3.1-mini',
      ].join('\n'),
    )
    expect(audit({ ...input, declared: [model('GPT-7')], snapshots: [page] })).toMatchObject([
      { kind: 'undeclared', id: 'gpt-7-sol' },
      { kind: 'undeclared', id: 'gpt-7-cyber-preview' },
      { kind: 'undeclared', id: 'gpt-live-2-video' },
      { kind: 'undeclared', id: 'gpt-realtime-3.1-mini' },
    ])
  })

  it('保留已声明型号的下线和缺失报告，套餐清单独立核对', () => {
    const gaps = audit({
      ...input,
      declared: [model('gpt-7-cyber'), model('gpt-live-2')],
      snapshots: [
        list('gpt-7-cyber gpt-realtime-3'),
        { role: 'deprecation', url: 'notice', markdown: 'gpt-7-cyber 于 2027-01-01 下线' },
        list('gpt-realtime-3', 'ark-plan'),
        {
          ...list('## 支持的模型\n| 模型 |\n| --- |\n| gpt-realtime-3 |', 'qwen-plan'),
          planTier: 'team',
        },
      ],
    })
    expect(gaps).toMatchObject([
      { kind: 'lifecycle', canonicalId: 'openai/gpt-7-cyber', proposed: { status: 'sunsetting' } },
      { kind: 'unlisted', id: 'gpt-live-2' },
      { kind: 'undeclared', channel: 'ark-plan', id: 'gpt-realtime-3' },
      { kind: 'undeclared', channel: 'qwen-plan', id: 'gpt-realtime-3' },
    ])
  })

  it('拒绝缺少锚点或依赖匹配状态的规则，分支只匹配部分 ID 时不跳过', () => {
    for (const pattern of [/gpt$/, /^gpt/, /^gpt$/g, /^gpt$/y, /^gpt$/m]) {
      expect(() => audit({ ...input, skippedFamilies: [pattern] })).toThrow('skippedFamilies')
    }
    const gaps = audit({ ...input, snapshots: [list('gpt-7')], skippedFamilies: [/^gpt|live$/] })
    expect(gaps).toMatchObject([{ kind: 'undeclared', id: 'gpt-7' }])
  })
})
