/** 并发抓取一批页面，失败的留到最后再补抓一轮。 */
import type { CapturedPage, PageEntry } from './snapshots'

export type LoadPage = (entry: PageEntry) => CapturedPage | Promise<CapturedPage>

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => R | Promise<R>,
): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length })
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      results[index] = await fn(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}

export interface LoadOptions {
  limit: number
  load: LoadPage
  /** 其余页面抓完后逐个补抓失败的页面。离线重放不传。 */
  retry?: { load: LoadPage; delayMs: number }
}

export async function loadPages(
  entries: PageEntry[],
  { limit, load, retry }: LoadOptions,
): Promise<CapturedPage[]> {
  const captured = await mapLimit(entries, limit, load)
  if (!retry || captured.every((page) => page.error === undefined)) return captured
  await new Promise((resolve) => setTimeout(resolve, retry.delayMs))
  for (const [index, page] of captured.entries()) {
    if (page.error === undefined) continue
    const again = await retry.load(entries[index]!)
    // 补抓仍失败时保留第一次的原因，它更接近真正的问题
    if (again.error === undefined) captured[index] = again
  }
  return captured
}
