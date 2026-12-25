/** 在 Actions 中直接用 Node 运行。新模型汇总只读取同一轮的完整平台产物。 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SOURCES } from './sources.ts'

const label = 'upstream-docs'

export function readNotification(directory: string, target: string) {
  if (target === '--digest') {
    // 必须逐个读取，不能用 glob 把未上传的文件误当作没有差距。
    const sections = SOURCES.map(({ key }) =>
      readFileSync(join(directory, `upstream-docs-${key}`, 'digest.md'), 'utf8').trim(),
    ).filter(Boolean)
    return {
      title: '上游文档对账：新模型汇总',
      content: sections.length
        ? [
            '以下非套餐模型尚未声明。请核对官方来源，接入需要的型号，或在 `scripts/upstream/sources.ts` 中注明跳过原因。',
            ...sections,
          ].join('\n\n')
        : '',
    }
  }
  if (!SOURCES.some(({ key }) => key === target)) throw new Error(`未知平台：${target}`)
  return {
    title: `上游文档对账：${target}`,
    content: readFileSync(join(directory, target, 'daily.md'), 'utf8').trim(),
  }
}

/** 正文变更逐次追加，不覆盖也不自动关闭：下一次比对用的是新基线，旧变更不会再出现。 */
export function appendChanges(content: string, owner: string, run = gh) {
  if (!content) return
  const title = '上游文档对账：正文变更'
  const body = `${content}\n\n---\n\n@${owner} 请核对声明里的参数、上下限和默认值，处理完关闭本 issue。`
  const current = openIssues(run).find((issue) => issue.title === title)
  if (current) run(['issue', 'comment', String(current.number), '--body-file', '-'], body)
  else createIssue(title, body, owner, run)
}

function gh(args: string[], input?: string) {
  return execFileSync('gh', args, { encoding: 'utf8', input })
}

function openIssues(run: typeof gh) {
  return JSON.parse(
    run(['issue', 'list', '--state', 'open', '--label', label, '--json', 'number,title,body']),
  ) as { number: number; title: string; body: string }[]
}

function createIssue(title: string, body: string, owner: string, run: typeof gh) {
  run(['label', 'create', label, '--color', 'BFD4F2', '--force'])
  run(
    [
      'issue',
      'create',
      '--title',
      title,
      '--label',
      label,
      '--assignee',
      owner,
      '--body-file',
      '-',
    ],
    body,
  )
}

export function syncIssue(
  { title, content }: ReturnType<typeof readNotification>,
  owner: string,
  run = gh,
) {
  const current = openIssues(run).find((issue) => issue.title === title)
  if (!content) {
    if (current)
      run([
        'issue',
        'close',
        String(current.number),
        '--comment',
        '本次核对已无此类差距，自动关闭。',
      ])
    return
  }
  const body = `${content}\n\n---\n\n@${owner} 请核对以上差距。`
  if (!current) {
    createIssue(title, body, owner, run)
  } else if (current.body.replaceAll('\r\n', '\n').trim() !== body) {
    const number = String(current.number)
    run(['issue', 'edit', number, '--body-file', '-'], body)
    run(['issue', 'comment', number, '--body', `@${owner} 对账结果有更新，请核对。`])
  }
}

if (import.meta.main) {
  const owner = process.env.GITHUB_REPOSITORY_OWNER
  if (!owner) throw new Error('缺少 GITHUB_REPOSITORY_OWNER')
  const [target = '', mode] = process.argv.slice(2)
  if (mode === '--changes')
    appendChanges(readFileSync(join('.upstream-docs', target, 'changes.md'), 'utf8').trim(), owner)
  else syncIssue(readNotification('.upstream-docs', target), owner)
}
