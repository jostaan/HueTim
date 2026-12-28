import crypto from 'node:crypto';
import { normalizeNfc } from '../../shared/vi.ts';

export type FeedSourceId = 'hdvn' | 'scout';

export interface FeedItem {
  id: string;
  title: string;
  link: string;
  publishedAt: string;
  excerpt: string;
  sourceName: string;
}

export interface FeedFetchResult {
  src: FeedSourceId;
  sourceName: string;
  feedUrl: string | null;
  fetchedAt: string;
  cached: boolean;
  items: FeedItem[];
  note?: string;
}

interface SourceSpec {
  id: FeedSourceId;
  label: string;
  baseUrl: string;
  allowedHosts: readonly string[];
}

export const FEED_SOURCES: Record<FeedSourceId, SourceSpec> = {
  hdvn: {
    id: 'hdvn',
    label: 'Hướng đạo Việt Nam (hdvn.info)',
    baseUrl: 'https://hdvn.info',
    allowedHosts: ['hdvn.info', 'www.hdvn.info'],
  },
  scout: {
    id: 'scout',
    label: 'Hướng đạo Thế giới (scout.org)',
    baseUrl: 'https://scout.org',
    allowedHosts: ['scout.org', 'www.scout.org'],
  },
};

export const FEED_MAX_BYTES = 2 * 1024 * 1024;
export const FEED_TIMEOUT_MS = 8_000;
export const FEED_MAX_REDIRECTS = 3;
export const FEED_CACHE_TTL_MS = 10 * 60 * 1000;

export function isValidFeedSource(value: unknown): value is FeedSourceId {
  return value === 'hdvn' || value === 'scout';
}

export function isPrivateOrDisallowedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  // Reject IPv4/IPv6 literals outright for hardcoded domain feeds
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return true;
  }
  return false;
}

export function assertAllowedSourceUrl(
  rawUrl: string,
  allowedHosts: readonly string[]
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL nguồn tin không hợp lệ.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Chỉ hỗ trợ kết nối HTTPS an toàn.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrDisallowedHost(host) || !allowedHosts.includes(host)) {
    throw new Error(`Máy chủ không nằm trong danh sách cho phép (${host}).`);
  }
  return parsed;
}

export function sanitizeSafeHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed link
  }
  return null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named !== undefined ? named : full;
  });
}

export function unwrapCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

export function stripHtmlToCleanText(rawHtml: string): string {
  const noCdata = unwrapCdata(rawHtml);
  const noBlocks = noCdata
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');
  const noTags = noBlocks.replace(/<[^>]+>/g, ' ');
  const decoded = decodeHtmlEntities(noTags);
  return normalizeNfc(decoded.replace(/\s+/g, ' ').trim());
}

function extractTagContent(block: string, tagNames: readonly string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = block.match(re);
    if (m && m[1]) {
      return m[1].trim();
    }
  }
  return '';
}

function extractAtomLink(entryBlock: string): string {
  const linkTags = entryBlock.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    const rel = (relMatch?.[1] ?? 'alternate').toLowerCase();
    if (rel === 'alternate' || !relMatch) {
      return hrefMatch[1];
    }
  }
  return '';
}

export function parseRssOrAtomXml(
  xml: string,
  sourceName: string,
  maxItems = 30
): FeedItem[] {
  const items: FeedItem[] = [];
  const rssItemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];

  if (rssItemMatches.length > 0) {
    for (const block of rssItemMatches.slice(0, maxItems)) {
      const rawTitle = extractTagContent(block, ['title']);
      const rawLink = extractTagContent(block, ['link', 'guid']);
      const rawDate = extractTagContent(block, ['pubDate', 'dc:date', 'updated']);
      const rawDesc = extractTagContent(block, ['description', 'content:encoded']);

      const title = stripHtmlToCleanText(rawTitle);
      const link = sanitizeSafeHttpUrl(unwrapCdata(rawLink));
      if (!title || !link) continue;

      const excerptFull = stripHtmlToCleanText(rawDesc);
      const excerpt =
        excerptFull.length > 240
          ? `${excerptFull.slice(0, 237).trim()}…`
          : excerptFull;
      const parsedMs = rawDate ? Date.parse(unwrapCdata(rawDate)) : Number.NaN;
      const publishedAt = Number.isFinite(parsedMs)
        ? new Date(parsedMs).toISOString()
        : '';

      const id = crypto
        .createHash('sha256')
        .update(link)
        .digest('hex')
        .slice(0, 16);

      items.push({
        id,
        title,
        link,
        publishedAt,
        excerpt,
        sourceName,
      });
    }
    return items;
  }

  const atomEntries = xml.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) ?? [];
  for (const block of atomEntries.slice(0, maxItems)) {
    const rawTitle = extractTagContent(block, ['title']);
    const rawLink =
      extractAtomLink(block) || extractTagContent(block, ['id']);
    const rawDate = extractTagContent(block, ['published', 'updated']);
    const rawDesc = extractTagContent(block, ['summary', 'content']);

    const title = stripHtmlToCleanText(rawTitle);
    const link = sanitizeSafeHttpUrl(unwrapCdata(rawLink));
    if (!title || !link) continue;

    const excerptFull = stripHtmlToCleanText(rawDesc);
    const excerpt =
      excerptFull.length > 240
        ? `${excerptFull.slice(0, 237).trim()}…`
        : excerptFull;
    const parsedMs = rawDate ? Date.parse(unwrapCdata(rawDate)) : Number.NaN;
    const publishedAt = Number.isFinite(parsedMs)
      ? new Date(parsedMs).toISOString()
      : '';

    const id = crypto
      .createHash('sha256')
      .update(link)
      .digest('hex')
      .slice(0, 16);

    items.push({
      id,
      title,
      link,
      publishedAt,
      excerpt,
      sourceName,
    });
  }

  return items;
}

export function discoverAlternateFeedUrls(
  html: string,
  baseUrl: string,
  allowedHosts: readonly string[]
): string[] {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  const discovered: string[] = [];
  const seen = new Set<string>();

  for (const tag of linkTags) {
    const typeMatch = tag.match(/\btype\s*=\s*["']([^"']+)["']/i);
    if (!typeMatch?.[1]) continue;
    const mime = typeMatch[1].toLowerCase();
    if (
      !mime.includes('application/rss+xml') &&
      !mime.includes('application/atom+xml')
    ) {
      continue;
    }
    const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    try {
      const resolved = new URL(decodeHtmlEntities(hrefMatch[1].trim()), baseUrl);
      const checked = assertAllowedSourceUrl(resolved.toString(), allowedHosts);
      // Skip comment feeds when main feed is also listed
      if (checked.pathname.includes('/comments/')) continue;
      if (!seen.has(checked.toString())) {
        seen.add(checked.toString());
        discovered.push(checked.toString());
      }
    } catch {
      // Ignore cross-origin or invalid alternate URLs
    }
  }
  return discovered;
}

export type FetchTextFn = (
  url: string,
  allowedHosts: readonly string[]
) => Promise<{ ok: boolean; status: number; finalUrl: string; body: string }>;

async function readResponseWithCap(
  response: Response,
  maxBytes: number
): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error('Phản hồi nguồn tin vượt quá giới hạn 2 MB.');
    }
  }

  if (!response.body) {
    const txt = await response.text();
    if (Buffer.byteLength(txt, 'utf8') > maxBytes) {
      throw new Error('Phản hồi nguồn tin vượt quá giới hạn 2 MB.');
    }
    return txt;
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error('Phản hồi nguồn tin vượt quá giới hạn 2 MB.');
        }
        chunks.push(Buffer.from(value));
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString('utf8');
}

export async function safeFetchSameHostText(
  initialUrl: string,
  allowedHosts: readonly string[]
): Promise<{ ok: boolean; status: number; finalUrl: string; body: string }> {
  let currentUrl = assertAllowedSourceUrl(initialUrl, allowedHosts).toString();

  for (let hop = 0; hop <= FEED_MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'HueTimNewsReader/1.0 (+https://huetim.org)',
          Accept:
            'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8',
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        if (hop >= FEED_MAX_REDIRECTS) {
          throw new Error('Nguồn tin chuyển hướng quá số lần cho phép.');
        }
        const location = response.headers.get('location')!;
        const nextUrl = new URL(location, currentUrl);
        currentUrl = assertAllowedSourceUrl(
          nextUrl.toString(),
          allowedHosts
        ).toString();
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          finalUrl: currentUrl,
          body: '',
        };
      }

      const body = await readResponseWithCap(response, FEED_MAX_BYTES);
      return {
        ok: true,
        status: response.status,
        finalUrl: currentUrl,
        body,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Không thể tải nguồn tin.');
}

interface FeedCacheEntry {
  expiresAtMs: number;
  data: FeedFetchResult;
}

export class FeedCacheStore {
  private readonly cache = new Map<FeedSourceId, FeedCacheEntry>();

  get(src: FeedSourceId, nowMs = Date.now()): FeedFetchResult | null {
    const entry = this.cache.get(src);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.cache.delete(src);
      return null;
    }
    return { ...entry.data, cached: true };
  }

  set(src: FeedSourceId, result: FeedFetchResult, nowMs = Date.now()): void {
    this.cache.set(src, {
      expiresAtMs: nowMs + FEED_CACHE_TTL_MS,
      data: { ...result, cached: false },
    });
  }

  clear(): void {
    this.cache.clear();
  }
}

export const defaultFeedCache = new FeedCacheStore();

export async function fetchFeedForSource(
  src: FeedSourceId,
  options: {
    cache?: FeedCacheStore;
    fetchFn?: FetchTextFn;
    forceRefresh?: boolean;
  } = {}
): Promise<FeedFetchResult> {
  const cache = options.cache ?? defaultFeedCache;
  if (!options.forceRefresh) {
    const hit = cache.get(src);
    if (hit) {
      return hit;
    }
  }

  const spec = FEED_SOURCES[src];
  const fetchFn = options.fetchFn ?? safeFetchSameHostText;
  const candidatePaths = ['/feed', '/rss', '/feed.xml'];

  for (const p of candidatePaths) {
    try {
      const res = await fetchFn(`${spec.baseUrl}${p}`, spec.allowedHosts);
      if (!res.ok || !res.body) continue;
      const items = parseRssOrAtomXml(res.body, spec.label);
      if (items.length > 0) {
        const out: FeedFetchResult = {
          src,
          sourceName: spec.label,
          feedUrl: res.finalUrl,
          fetchedAt: new Date().toISOString(),
          cached: false,
          items,
        };
        cache.set(src, out);
        return out;
      }
    } catch {
      // Continue trying next feed path
    }
  }

  // Fallback discovery via homepage <link rel="alternate" type="application/rss+xml">
  try {
    const home = await fetchFn(spec.baseUrl, spec.allowedHosts);
    if (home.ok && home.body) {
      const discovered = discoverAlternateFeedUrls(
        home.body,
        home.finalUrl,
        spec.allowedHosts
      );
      for (const feedUrl of discovered) {
        try {
          const res = await fetchFn(feedUrl, spec.allowedHosts);
          if (!res.ok || !res.body) continue;
          const items = parseRssOrAtomXml(res.body, spec.label);
          if (items.length > 0) {
            const out: FeedFetchResult = {
              src,
              sourceName: spec.label,
              feedUrl: res.finalUrl,
              fetchedAt: new Date().toISOString(),
              cached: false,
              items,
            };
            cache.set(src, out);
            return out;
          }
        } catch {
          // Continue
        }
      }
    }
  } catch {
    // Homepage unreachable
  }

  const emptyOut: FeedFetchResult = {
    src,
    sourceName: spec.label,
    feedUrl: null,
    fetchedAt: new Date().toISOString(),
    cached: false,
    items: [],
    note: `Nguồn ${spec.label} hiện không cung cấp dòng tin RSS/Atom hợp lệ.`,
  };
  cache.set(src, emptyOut);
  return emptyOut;
}
