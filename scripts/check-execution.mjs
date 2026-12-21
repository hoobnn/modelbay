// 执行层边界同时检查源码、发布类型和真实 ESM 加载，防止 barrel export 意外拉起默认执行器。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join, sep } from 'node:path'
import { PassThrough } from 'node:stream'
import { fileURLToPath } from 'node:url'

const packages = fileURLToPath(new URL('../packages/', import.meta.url))
const isSdk = (name) => /^(ai($|\/)|@ai-sdk\/)/.test(name)
const sdkImport =
  /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"](?:ai(?:\/[^'"]*)?|@ai-sdk\/[^'"]+)['"]/

const executionDeps = {}
for (const entry of readdirSync(packages, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const root = join(packages, entry.name)
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  if (['shared', 'modelbay'].includes(entry.name)) {
    executionDeps[entry.name] = Object.fromEntries(
      Object.entries(manifest.dependencies).filter(([name]) => isSdk(name)),
    )
  } else {
    const deps = {
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    }
    assert.deepEqual(Object.keys(deps).filter(isSdk), [], `${entry.name} 不应依赖 AI SDK`)
  }
  const src = join(root, 'src')
  for (const file of readdirSync(src, { recursive: true })) {
    if (!file.endsWith('.ts') || (entry.name === 'shared' && file.split(sep)[0] === 'vercel'))
      continue
    assert.doesNotMatch(
      readFileSync(join(src, file), 'utf8'),
      sdkImport,
      `${entry.name}/src/${file}`,
    )
  }
  if (!manifest.private) {
    const dist = join(root, 'dist')
    for (const file of readdirSync(dist, { recursive: true })) {
      if (!/\.d\.[cm]?ts$/.test(file)) continue
      assert.doesNotMatch(
        readFileSync(join(dist, file), 'utf8'),
        sdkImport,
        `${entry.name}/dist/${file}`,
      )
    }
  }
}

assert.deepEqual(executionDeps.modelbay, executionDeps.shared, '发布包和内置执行器的依赖必须一致')

// 在单独的检查进程里拒绝 SDK 和外部请求，即使调用方吞掉导入异常也能查出。
const attempted = new Set()
registerHooks({
  resolve(name, context, next) {
    if (isSdk(name)) {
      attempted.add(name)
      throw new Error(`意外加载 ${name}`)
    }
    return next(name, context)
  },
})
globalThis.fetch = async () => {
  throw new Error('离线检查不允许联网')
}

const { ark, bailian, createAdapterContext, createModelbay, PLATFORMS } =
  await import('../packages/modelbay/dist/index.mjs')
const { runCli, createCliDeps } = await import('../packages/cli/dist/index.mjs')
const { startServer, mcpPlatforms, encodeMessage } = await import('../packages/mcp/dist/index.mjs')
const executor = {
  async image() {
    return { images: [{ data: Uint8Array.of(1) }] }
  },
  async startVideo() {
    return 'offline-job'
  },
  async embed() {
    return { data: [{ index: 0, embedding: [1] }] }
  },
  async *events(stream) {
    const text = await new Response(stream).text()
    const output = [{ type: 'message', content: [{ type: 'output_text', text }] }]
    yield { type: 'response.completed', response: { status: 'completed', output } }
  },
  async chat({ model }) {
    return { state: 'succeeded', outputs: [{ type: 'text', text: 'offline-' + model }] }
  },
}
const env = {
  MINIMAX_API_KEY: 'fixture',
  ARK_API_KEY: 'fixture',
  BAILIAN_API_KEY: 'fixture',
  DEEPSEEK_API_KEY: 'fixture',
}
const sdk = createModelbay({ executor, secrets: env })
assert.ok(sdk.registry.all().length > 0 && sdk.doctor().ok)
const defaultId = (capability, channel) => sdk.registry.defaultFor(capability, channel).channel.id
const context = createAdapterContext({ executor, secrets: env })
const image = await sdk.generate({
  capability: 'image.generate',
  model: 'ark:' + defaultId('image.generate', 'ark'),
  input: { prompt: 'test' },
})
assert.deepEqual(image.outputs[0].data, Uint8Array.of(1))
const task = await ark.arkAdapter.submit(
  {
    capability: 'video.generate',
    model: defaultId('video.generate', 'ark'),
    input: { prompt: 'test' },
  },
  context,
)
assert.equal(task.remoteId, 'offline-job')
const vectors = await bailian.textEmbed({ texts: ['test'] }, context, bailian.models)
assert.deepEqual(vectors.data[0].embedding, [1])
const responses = createModelbay({
  secrets: env,
  executor,
  fetch: async () =>
    new Response('stream-test', { headers: { 'content-type': 'text/event-stream' } }),
})
const stream = await responses.generate({
  capability: 'text.chat',
  model: 'deepseek:' + defaultId('text.chat', 'deepseek'),
  input: { messages: [{ role: 'user', content: 'hi' }], extra: { api: 'responses' } },
})
assert.equal(stream.outputs[0].text, 'stream-test')

const model = defaultId('text.chat', 'minimax')
const lines = []
const io = { stdout: (line) => lines.push(line), stderr: (line) => assert.fail(line) }
const args = [
  'generate',
  '--capability',
  'text.chat',
  '--model',
  'minimax:' + model,
  '--prompt',
  'hi',
]
assert.equal(await runCli(args, io, createCliDeps(sdk)), 0)
assert.ok(lines.join('').includes('offline-' + model))

for (const { key } of mcpPlatforms()) {
  const input = new PassThrough()
  const output = new PassThrough()
  const server = await startServer(key, { env, executor, input, output })
  try {
    assert.ok(server.set.all.length > 0, key)
    if (key !== 'minimax') continue
    const reply = once(output, 'data', { signal: AbortSignal.timeout(3000) })
    input.write(
      encodeMessage(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'chat', arguments: { prompt: 'hi', model } },
        },
        'line',
      ),
    )
    const result = JSON.parse((await reply)[0].toString()).result
    assert.ok(
      result?.content?.some((item) => item.text?.includes('offline-' + model)),
      JSON.stringify(result),
    )
  } finally {
    server.detach()
    input.destroy()
    output.destroy()
  }
}

assert.deepEqual([...attempted], [])
console.log(
  `执行层隔离检查通过：${PLATFORMS.length} 个平台，SDK、CLI 和 MCP 无需加载 AI SDK 即可使用自定义执行器`,
)
