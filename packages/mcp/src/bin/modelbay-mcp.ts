#!/usr/bin/env node
/** `modelbay-mcp [平台]`：不带参数启动统一入口，带平台名只启动该平台。 */
import { mcpPlatforms, startServer, startUnifiedServer } from '../launch'

const key = process.argv[2]
if (key === '--help' || key === '-h') {
  const keys = mcpPlatforms().map((platform) => platform.key)
  process.stdout.write(
    `用法：modelbay-mcp [平台]\n不带参数时提供所有已配置密钥的平台。\n可选平台：${keys.join('、')}\n`,
  )
} else if (key) {
  await startServer(key)
} else {
  await startUnifiedServer()
}
