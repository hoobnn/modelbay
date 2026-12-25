#!/usr/bin/env node
/**
 * `modelbay` bin entry. This is the only module allowed to touch `process.*`.
 * It wires the real SDK into the injected `CliDeps` that `runMain()` needs.
 */
import { enableCompileCache } from 'node:module'

// 编译结果缓存到系统临时目录，之后启动更快；静态导入会先于这行执行，所以下面用动态导入
enableCompileCache()
const [{ createModelbay }, { createCliDeps }, { runMain }] = await Promise.all([
  import('modelbay'),
  import('../deps'),
  import('../main'),
])

const code = await runMain({
  argv: process.argv.slice(2),
  io: {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  },
  createDeps: () => createCliDeps(createModelbay()),
})

process.exitCode = code
