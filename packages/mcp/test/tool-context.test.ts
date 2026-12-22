import { describe, expect, it } from 'vite-plus/test'
import { generateTools } from '../src/generate'
import { mcpPlatforms } from '../src/launch'
import { createHandlers } from '../src/routing'
import { MCP_TOOL_GROUPS, type MCPTool } from '../src/types'
import { fakeContext, platformOf } from './fixtures'

function connection(key: string, tools?: string[]) {
  const platform = platformOf(key)
  const set = generateTools(platform, { tools })
  const options = {
    set,
    context: fakeContext(),
    groups: MCP_TOOL_GROUPS.default,
    secrets: platform.secrets,
    serverInfo: { name: 'test', version: '1' },
  }
  return {
    compact: createHandlers({ ...options, toolDetail: 'compact' }),
    full: createHandlers({ ...options, toolDetail: 'full' }),
  }
}

/** 只允许去掉清单说明、根标题和模型目录，保留所有调用约束及安全提示字段。 */
function contract(tool: MCPTool) {
  const copy = structuredClone(tool)
  delete copy.inputSchema.title
  if (copy.inputSchema.properties?.model) delete copy.inputSchema.properties.model.description
  const { description: _description, ...rest } = copy
  return rest
}

describe('MCP 工具上下文', () => {
  it('六个平台精简清单保持调用契约，清单体积显著小于完整帮助', async () => {
    let compactBytes = 0
    let fullBytes = 0
    for (const { key } of mcpPlatforms()) {
      const { compact, full } = connection(key)
      const brief = await compact.listTools()
      const detailed = await full.listTools()
      expect(brief.map(contract)).toEqual(detailed.map(contract))
      expect(brief.every((tool) => tool.description.trim().length > 0)).toBe(true)
      expect(JSON.stringify(brief)).not.toContain('可用模型（由声明派生）')
      compactBytes += Buffer.byteLength(JSON.stringify(brief))
      fullBytes += Buffer.byteLength(JSON.stringify(detailed))
    }
    expect(compactBytes).toBeLessThan(fullBytes * 0.7)
  })

  it('按需获取单个工具的模型限制和原始输入 schema，清单不会修改帮助内容', async () => {
    const { compact, full } = connection('ark')
    const brief = (await compact.listTools()).find((t) => t.name === 'generate_video')!
    const detail = (await full.listTools()).find((t) => t.name === 'generate_video')!
    expect(brief.description).toContain('计费')
    expect(brief.inputSchema.properties?.model?.description).not.toContain('doubao-seedance')
    expect(detail.description).toContain('doubao-seedance')
    const help = await compact.callTool('get_tool_help', { tool: brief.name })
    expect(help.content[0].text).toBe(detail.description)
    const schema = await compact.callTool('get_tool_help', {
      tool: brief.name,
      include_schema: true,
    })
    expect(JSON.parse(schema.content[0].text.slice(detail.description.length))).toEqual(
      detail.inputSchema,
    )
  })

  it('本地帮助、任务查询和无模型服务不混入首个对话模型的参数', async () => {
    for (const [key, name] of [
      ['openai', 'get_tool_help'],
      ['ark', 'get_job'],
      ['deepseek', 'list_remote_files'],
    ] as const) {
      const { full } = connection(key)
      const tool = (await full.listTools()).find((t) => t.name === name)!
      expect(tool.inputSchema.properties).not.toHaveProperty('reasoning_effort')
      expect(tool.inputSchema.properties).not.toHaveProperty('web_search')
      expect(tool.description).not.toContain('可用模型（由声明派生）')
    }
  })

  it('工具选择与分组取交集，清单、帮助、Skill 和实际调用一致', async () => {
    const { compact } = connection('minimax', ['generate_image', 'delete_video_task'])
    const tools = await compact.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'generate_image',
      'get_tool_help',
      'list_declared_models',
    ])
    const uris = [...compact.skills!.entries.keys()]
    expect(uris.some((uri) => uri.includes('/modelbay-image/'))).toBe(true)
    expect(uris.some((uri) => uri.includes('/modelbay-video/'))).toBe(false)
    const help = await compact.callTool('get_tool_help', { tool: 'generate_video' })
    expect(help.content[0].text).not.toContain('generate_video')
    for (const name of ['generate_video', 'delete_video_task'])
      expect(await compact.callTool(name, {})).toMatchObject({ isError: true })
  })

  it('模型查询叠加关键词、渠道和能力筛选，未筛选的目录仍然完整', async () => {
    const { compact } = connection('ark')
    const args = {
      keyword: ' ARK-PLAN:DOUBAO-SEEDANCE ',
      capability: 'video.generate',
      channel: 'ark-plan',
    }
    const filtered = await compact.callTool('list_declared_models', args)
    const { models } = JSON.parse(filtered.content[0].text)
    expect(filtered.structuredContent).toEqual({ models })
    expect(models.length).toBeGreaterThan(0)
    for (const model of models) {
      expect(model.channels).toMatchObject([
        { channel: 'ark-plan', id: expect.stringMatching(/seedance/) },
      ])
    }
    const all = await compact.callTool('list_declared_models', {})
    expect(all.content[0].text).toContain('doubao-seedance-2-6-261215')
    expect(all.content[0].text.length).toBeGreaterThan(filtered.content[0].text.length)
  })
})
