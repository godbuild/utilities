import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { parse } from 'node-html-parser'
import { UserError } from './errors'
import type { FaviconResponse } from './types'

const PAGE_BYTE_LIMIT = 400 * 1024
const ICON_BYTE_LIMIT = 512 * 1024
const MAX_REDIRECTS = 4
const USER_AGENT =
  'Mozilla/5.0 (compatible; UtilitiesFaviconBot/1.0; +https://example.com/bot) AppleWebKit/537.36 Chrome/124 Safari/537.36'

export function normalizeSiteUrl(input: string): URL {
  const trimmed = input.trim()
  if (!trimmed) throw new UserError('Enter a website address first.')

  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new UserError('That does not look like a valid web address.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UserError('Only http and https addresses are supported.')
  }
  if (!url.hostname) throw new UserError('That does not look like a valid web address.')
  url.hash = ''
  return url
}

function isPrivateIpv4(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a, b, c] = parts
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  return false
}

function isPrivateIpv6(address: string): boolean {
  const lower = address.toLowerCase()
  if (lower === '::' || lower === '::1') return true
  if (lower.startsWith('::ffff:')) return isPrivateIpv4(lower.slice(7))
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true
  if (/^fe[89ab]/.test(lower)) return true
  if (lower.startsWith('ff')) return true
  return false
}

async function assertPublicHost(url: URL): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!hostname) throw new UserError('That does not look like a valid web address.')
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new UserError('Local addresses cannot be browsed.', 400)
  }

  const version = isIP(hostname)
  if (version === 4) {
    if (isPrivateIpv4(hostname)) throw new UserError('Local addresses cannot be browsed.', 400)
    return
  }
  if (version === 6) {
    if (isPrivateIpv6(hostname)) throw new UserError('Local addresses cannot be browsed.', 400)
    return
  }

  let addresses: { address: string; family: number }[]
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true })
  } catch {
    throw new UserError('That address could not be resolved.', 404)
  }
  if (addresses.length === 0) throw new UserError('That address could not be resolved.', 404)
  for (const entry of addresses) {
    const blocked = entry.family === 6 ? isPrivateIpv6(entry.address) : isPrivateIpv4(entry.address)
    if (blocked) throw new UserError('Local addresses cannot be browsed.', 400)
  }
}

async function readLimited(response: Response, maxBytes: number): Promise<Buffer> {
  const announced = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(announced) && announced > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    throw new UserError('The remote file is too large.', 413)
  }
  if (!response.body) return Buffer.alloc(0)

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw new UserError('The remote file is too large.', 413)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

interface SafeFetchResult {
  buffer: Buffer
  contentType: string
  finalUrl: URL
}

async function safeFetch(target: URL, options: { maxBytes: number; accept: string; timeoutMs?: number }): Promise<SafeFetchResult> {
  let current = target
  const timeoutMs = options.timeoutMs ?? 7000

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(current)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'user-agent': USER_AGENT, accept: options.accept },
      })

      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => undefined)
        const location = response.headers.get('location')
        if (!location) throw new UserError('The site returned an unexpected redirect.', 502)
        let next: URL
        try {
          next = new URL(location, current)
        } catch {
          throw new UserError('The site returned an unexpected redirect.', 502)
        }
        if (next.protocol !== 'http:' && next.protocol !== 'https:') {
          throw new UserError('The site redirected to an unsupported address.', 502)
        }
        current = next
        continue
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw new UserError(`The site responded with HTTP ${response.status}.`, 502)
      }

      const buffer = await readLimited(response, options.maxBytes)
      const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
      return { buffer, contentType, finalUrl: current }
    } catch (error) {
      if (error instanceof UserError) throw error
      const name = (error as Error).name
      if (name === 'AbortError' || name === 'TimeoutError') {
        throw new UserError('The site took too long to respond.', 504)
      }
      throw new UserError('The site could not be reached.', 502)
    } finally {
      clearTimeout(timer)
    }
  }

  throw new UserError('The site redirected too many times.', 502)
}

function sniffImage(buffer: Buffer, contentType: string): { mime: string } | null {
  if (buffer.length < 4) return null

  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return { mime: 'image/png' }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: 'image/jpeg' }
  if (buffer.subarray(0, 4).toString('latin1') === 'GIF8') return { mime: 'image/gif' }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return { mime: 'image/webp' }
  }
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return { mime: 'image/x-icon' }
  }
  if (buffer.subarray(0, 2).toString('latin1') === 'BM') return { mime: 'image/bmp' }

  const head = buffer.subarray(0, 600).toString('utf8')
  if (contentType === 'image/svg+xml' || /^\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
    return { mime: 'image/svg+xml' }
  }
  return null
}

function normalizeSvg(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/i, (match, attributes: string) => {
    const hasWidth = /\bwidth\s*=/i.test(attributes)
    const hasHeight = /\bheight\s*=/i.test(attributes)
    if (hasWidth && hasHeight) return match
    let next = attributes
    if (!hasWidth) next += ' width="128"'
    if (!hasHeight) next += ' height="128"'
    return `<svg${next}>`
  })
}

interface IconCandidate {
  url: URL
  score: number
}

function extractPageInfo(html: string, base: URL): { title: string; candidates: URL[] } {
  const root = parse(html)
  const title = root.querySelector('title')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) ?? ''

  const scored: IconCandidate[] = []
  for (const link of root.querySelectorAll('link')) {
    const rel = (link.getAttribute('rel') ?? '').toLowerCase()
    const href = link.getAttribute('href')
    if (!href) continue
    if (!/(^|\s)(shortcut\s+)?icon(\s|$)|apple-touch-icon|mask-icon/.test(rel)) continue

    let resolved: URL
    try {
      resolved = new URL(href, base)
    } catch {
      continue
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue

    const sizes = (link.getAttribute('sizes') ?? '').toLowerCase()
    const pathname = resolved.pathname.toLowerCase()
    let score = 0
    if (rel.includes('apple-touch-icon')) score += 6
    if (rel.includes('mask-icon')) score += 2
    if (rel.includes('shortcut')) score += 4
    else if (/(^|\s)icon(\s|$)/.test(rel)) score += 10
    if (sizes.includes('any') || pathname.endsWith('.svg')) score += 8
    const sizeMatch = /(\d+)x(\d+)/.exec(sizes)
    if (sizeMatch) score += Math.min(Number(sizeMatch[1]), 256) / 32
    if (pathname.endsWith('.png')) score += 2
    if (pathname.endsWith('.ico')) score -= 1
    scored.push({ url: resolved, score })
  }

  scored.sort((a, b) => b.score - a.score)
  const seen = new Set<string>()
  const candidates: URL[] = []
  for (const candidate of scored) {
    const key = candidate.url.toString()
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push(candidate.url)
  }

  const fallback = new URL('/favicon.ico', base.origin)
  if (!seen.has(fallback.toString())) candidates.push(fallback)

  return { title, candidates }
}

export async function fetchFavicon(input: string): Promise<FaviconResponse> {
  const pageUrl = normalizeSiteUrl(input)
  await assertPublicHost(pageUrl)

  let base = pageUrl
  let title = ''
  let candidates: URL[] = [new URL('/favicon.ico', pageUrl.origin)]

  try {
    const page = await safeFetch(pageUrl, {
      maxBytes: PAGE_BYTE_LIMIT,
      accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
    })
    base = page.finalUrl
    const info = extractPageInfo(page.buffer.toString('utf8'), base)
    title = info.title
    if (info.candidates.length > 0) candidates = info.candidates
  } catch (error) {
    // Pages may block bots or be too heavy; the icon may still live at a known path.
    if (error instanceof UserError && error.status === 400) throw error
  }

  for (const candidate of candidates.slice(0, 6)) {
    try {
      const icon = await safeFetch(candidate, {
        maxBytes: ICON_BYTE_LIMIT,
        accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5',
        timeoutMs: 6000,
      })
      const sniffed = sniffImage(icon.buffer, icon.contentType)
      if (!sniffed) continue

      const outputBuffer =
        sniffed.mime === 'image/svg+xml'
          ? Buffer.from(normalizeSvg(icon.buffer.toString('utf8')), 'utf8')
          : icon.buffer

      return {
        domain: base.hostname.replace(/^www\./, ''),
        title,
        icon: `data:${sniffed.mime};base64,${outputBuffer.toString('base64')}`,
        source: candidate.toString(),
      }
    } catch {
      continue
    }
  }

  throw new UserError('No site icon could be found for that address.', 404)
}
