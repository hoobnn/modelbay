/**
 * 分档抓取官方文档，统一产出 Markdown：
 *
 * 1. `markdown`：带 `Accept: text/markdown` 请求，站点直接返回 Markdown（MiniMax、OpenAI、火山套餐页）。
 * 2. `markdown-suffix`：在路径后加 `.md`（阿里云帮助中心）。
 * 3. `embedded-markdown`：HTML 里给出了 Markdown 地址（火山文档的 `LlmsMdUrl`）。
 * 4. `rendered`：以上都没有时用无头浏览器渲染，再把正文 DOM 转成 Markdown（阿里云公告页）。
 *
 * 只抓白名单里的官方 https 域名；失败一律抛错，不把抓取失败当成「没有变化」。
 */
import { isOfficialUrl, RENDER_SELECTORS } from './sources'

type FetchMethod = 'markdown' | 'markdown-suffix' | 'embedded-markdown' | 'rendered'

export interface FetchedPage {
  url: string
  method: FetchMethod
  markdown: string
}

const USER_AGENT = 'Mozilla/5.0 (compatible; modelbay-upstream-docs/1.0)'

/**
 * 同一篇文档的另一个入口：`www.volcengine.com/docs` 连续请求会被反爬校验拦下，
 * 控制台里的方舟文档要浏览器渲染；文档站对两者都直接返回 Markdown。
 */
function fetchUrl(url: string): string {
  return url
    .replace(/^https:\/\/www\.volcengine\.com\/docs\//, 'https://docs.volcengine.com/docs/')
    .replace(
      /^https:\/\/console\.volcengine\.com\/ark\/region:cn-beijing\/docs\/([\w-]+)$/,
      'https://docs.volcengine.com/docs/ark/$1?lang=zh',
    )
}
const MAX_BYTES = 16 * 1024 * 1024

interface RawResponse {
  status: number
  type: string
  body: string
  url: string
}

async function get(url: string, accept: string, timeoutMs: number): Promise<RawResponse> {
  if (!isOfficialUrl(url)) throw new Error(`不是白名单里的官方 https 地址：${url}`)
  const request = () =>
    fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    })
  // 只重试文档 GET 的瞬时连接错误。HTTP 状态码仍由下方的分档和退避规则处理。
  const response = await request().catch(async (error: unknown) => {
    const cause = error instanceof TypeError ? error.cause : undefined
    if (
      !(cause instanceof Error) ||
      !('code' in cause) ||
      ![
        'ECONNRESET',
        'ETIMEDOUT',
        'EAI_AGAIN',
        'UND_ERR_SOCKET',
        'UND_ERR_CONNECT_TIMEOUT',
      ].includes(String(cause.code))
    )
      throw error
    await new Promise((resolve) => setTimeout(resolve, 300))
    return request()
  })
  if (!isOfficialUrl(response.url)) throw new Error(`跳转到了白名单外的地址：${response.url}`)
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength > MAX_BYTES) throw new Error(`响应超过 16MB：${url}`)
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    body: new TextDecoder('utf-8').decode(buffer),
    url: response.url,
  }
}

function looksLikeMarkdown(response: RawResponse): boolean {
  if (response.status !== 200) return false
  if (!/markdown|text\/plain/i.test(response.type)) return false
  return Boolean(response.body.trim()) && !/^\s*<(!doctype|html)/i.test(response.body)
}

function markdownSuffixUrl(url: string): string {
  const parsed = new URL(url)
  parsed.pathname = `${parsed.pathname.replace(/\/$/, '')}.md`
  parsed.hash = ''
  return parsed.href
}

function embeddedMarkdownUrl(html: string): string | null {
  const match = /"LlmsMdUrl":"((?:[^"\\]|\\.)+)"/.exec(html)
  if (!match) return null
  return JSON.parse(`"${match[1]}"`) as string
}

interface Renderer {
  render(url: string, timeoutMs: number): Promise<string>
  close(): Promise<void>
}

let renderer: Promise<Renderer> | null = null

/** 浏览器只在确实需要渲染时才加载，离线命令和不需要渲染的平台不依赖 Playwright。 */
async function getRenderer(): Promise<Renderer> {
  renderer ??= (async () => {
    const { chromium } = await import('playwright')
    // 云端容器自带浏览器、出网要走代理时，用环境变量指定，不必改代码
    const executablePath = process.env.UPSTREAM_CHROMIUM_PATH
    const proxy = process.env.HTTPS_PROXY
    const browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      ...(proxy ? { proxy: { server: proxy } } : {}),
    })
    return {
      async render(url, timeoutMs) {
        const page = await browser.newPage()
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
          if (!isOfficialUrl(page.url())) throw new Error(`跳转到了白名单外的地址：${page.url()}`)
          const { root, body } = RENDER_SELECTORS[new URL(url).hostname]!
          // 标题、日期由服务端直出，正文由脚本填充：只等整个容器会把没有正文的页面当成抓取成功。
          await page.waitForFunction(
            (target) =>
              (document.querySelector<HTMLElement>(target)?.innerText.trim().length ?? 0) >= 50,
            body,
            { timeout: timeoutMs },
          )
          if (!isOfficialUrl(page.url())) throw new Error(`跳转到了白名单外的地址：${page.url()}`)
          return await page.$eval(root, domToMarkdown)
        } finally {
          await page.close()
        }
      },
      close: () => browser.close(),
    }
  })()
  return renderer
}

export async function closeRenderer(): Promise<void> {
  if (!renderer) return
  const current = await renderer
  renderer = null
  await current.close()
}

/**
 * 在页面里执行：把正文 DOM 转成 Markdown。标题转 `#`，表格转 `|` 表格（单元格内换行转 `<br>`），
 * 其余块级元素取可见文本。函数会被序列化进浏览器，不能引用外部变量。
 */
function domToMarkdown(root: Element): string {
  const out: string[] = []
  const cell = (element: Element) =>
    ((element as HTMLElement).innerText ?? '')
      .trim()
      .replace(/\|/g, '\\|')
      .replace(/\s*\n\s*/g, '<br>')
  // 有的公告把清单做成图片，留下标记供报告提示
  const images = (element: Element) =>
    [element, ...element.querySelectorAll('img')].flatMap((item) =>
      item.tagName === 'IMG' && (item as HTMLImageElement).src.startsWith('https:')
        ? [`![图片](${(item as HTMLImageElement).src})`]
        : [],
    )
  const walk = (element: Element) => {
    const tag = element.tagName.toLowerCase()
    if (tag === 'img') {
      out.push(...images(element), '')
      return
    }
    const style = getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden') return
    if (/^h[1-6]$/.test(tag)) {
      const text = (element as HTMLElement).innerText.trim()
      if (text) out.push(`${'#'.repeat(Number(tag[1]))} ${text.replace(/\s+/g, ' ')}`, '')
      return
    }
    if (tag === 'table') {
      const rows = [...element.querySelectorAll('tr')]
      rows.forEach((row, index) => {
        const cells = [...row.querySelectorAll('th, td')].map(cell)
        out.push(`| ${cells.join(' | ')} |`)
        if (index === 0) out.push(`|${cells.map(() => '---').join('|')}|`)
      })
      out.push('', ...images(element))
      return
    }
    if (tag === 'script' || tag === 'style' || tag === 'noscript') return
    const blockChildren = [...element.children].some((child) =>
      /^(div|p|section|article|ul|ol|li|table|h[1-6]|pre|blockquote)$/i.test(child.tagName),
    )
    if (blockChildren) {
      for (const child of element.children) walk(child)
      return
    }
    const text = ((element as HTMLElement).innerText ?? '').trim()
    if (text) out.push(tag === 'li' ? `- ${text}` : text, '')
    out.push(...images(element))
  }
  walk(root)
  return out.join('\n')
}

export interface FetchOptions {
  timeoutMs?: number
  /** 拿不到 Markdown 时每次重试前的等待；第一项是首次抓取，一般写 0 */
  retryDelaysMs?: number[]
}

/** 按档位抓一个页面，返回 Markdown。 */
export async function fetchPage(
  original: string,
  options: FetchOptions = {},
): Promise<FetchedPage> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const url = fetchUrl(original)
  // 公告站只提供动态正文，直接渲染，避免每个详情页都等待 Markdown 的两轮退避。
  if (RENDER_SELECTORS[new URL(url).hostname]) {
    if (!isOfficialUrl(url)) throw new Error(`不是白名单里的官方 https 地址：${url}`)
    const markdown = await (await getRenderer()).render(url, timeoutMs)
    if (markdown.trim().length < 100) throw new Error(`渲染后的正文过短，疑似错误页：${original}`)
    return { url: original, method: 'rendered', markdown }
  }
  // 阿里云帮助中心连续请求一多会回滑块校验页（HTTP 200 的 HTML），过一阵自己解除，隔开再重试
  let page: FetchedPage | null = null
  for (const delay of options.retryDelaysMs ?? [0, 20_000, 60_000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    page = await fetchMarkdown(url, timeoutMs)
    if (page) break
  }
  if (page) return { ...page, url: original }
  throw new Error(`没拿到 Markdown 版本，且该域名不在 RENDER_SELECTORS 里：${original}`)
}

/** 只认 `.md` 的站点：先抓 `.md`，省掉一次 HTML 请求（阿里云帮助中心请求一多就回滑块校验页）。 */
const SUFFIX_FIRST_HOSTS = new Set([
  'help.aliyun.com',
  'docs.bailian.console.aliyun.com',
  'platform.qianwenai.com',
])

async function fetchMarkdown(url: string, timeoutMs: number): Promise<FetchedPage | null> {
  const suffixFirst = SUFFIX_FIRST_HOSTS.has(new URL(url).hostname)
  const getSuffix = () =>
    get(markdownSuffixUrl(url), 'text/markdown, text/plain', timeoutMs).catch(() => null)
  if (suffixFirst) {
    const first = await getSuffix()
    if (first?.status === 429) return null
    if (first && looksLikeMarkdown(first))
      return { url, method: 'markdown-suffix', markdown: first.body }
  }
  const direct = await get(url, 'text/markdown, text/plain;q=0.9, text/html;q=0.8', timeoutMs)
  if (direct.status === 429 || direct.status >= 500) return null
  if (looksLikeMarkdown(direct)) return { url, method: 'markdown', markdown: direct.body }

  if (!suffixFirst) {
    const suffix = await getSuffix()
    if (suffix && looksLikeMarkdown(suffix))
      return { url, method: 'markdown-suffix', markdown: suffix.body }
  }

  const embedded = direct.status === 200 ? embeddedMarkdownUrl(direct.body) : null
  if (embedded) {
    const response = await get(embedded, 'text/markdown, text/plain', timeoutMs)
    if (looksLikeMarkdown(response)) {
      return { url, method: 'embedded-markdown', markdown: response.body }
    }
  }

  if (direct.status >= 400 && direct.status !== 403) {
    throw new Error(`官方文档返回 HTTP ${direct.status}：${url}`)
  }
  return null
}

/** 页面里链到的地址（Markdown 链接和裸链接），用于跟进公告详情。 */
export function linksIn(markdown: string): string[] {
  const found = [
    ...[...markdown.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((match) => match[1]!),
    ...[...markdown.matchAll(/(?<!\()https?:\/\/[^\s)\]<>"']+/g)].map((match) => match[0]),
  ]
  return [...new Set(found.map((url) => url.replace(/[.,;，。]+$/, '')))]
}
