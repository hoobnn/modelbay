import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vite-plus/test'

const directories: string[] = []

/** 文件级夹具和单个用例都可以使用，整套用例结束后统一回收。 */
export function testDirectory(): string {
  const dir = mkdtempSync(join(tmpdir(), 'modelbay-test-'))
  directories.push(dir)
  return dir
}

afterAll(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true })
})
