import { definePackageConfig } from '../../vite.package'
import pkg from './package.json' with { type: 'json' }

// 根入口和 ./node 由公共配置发现，其余公开子路径按约定映射到 src/platform。
const entries: Record<string, string> = {}
for (const key of Object.keys(pkg.exports)) {
  if (key === '.' || key === './node') continue
  const name = key.slice(2)
  entries[name] = `src/platform/${name.replace(/\/node$/, '-node')}.ts`
}

export default definePackageConfig(import.meta.url, { bundleWorkspace: true, entries })
