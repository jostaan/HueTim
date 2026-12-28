import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createFeedRouter } from '../routes/feed.ts';
import {
  assertAllowedSourceUrl,
  discoverAlternateFeedUrls,
  FeedCacheStore,
  fetchFeedForSource,
  parseRssOrAtomXml,
  sanitizeSafeHttpUrl,
  stripHtmlToCleanText,
} from './feedService.ts';

test('assertAllowedSourceUrl enforces https and hardcoded host allowlist (blocks SSRF)', () => {
  assert.doesNotThrow(() =>
    assertAllowedSourceUrl('https://hdvn.info/feed/', ['hdvn.info', 'www.hdvn.info'])
  );
  assert.throws(() =>
    assertAllowedSourceUrl('http://hdvn.info/feed/', ['hdvn.info', 'www.hdvn.info'])
  );
  assert.throws(() =>
    assertAllowedSourceUrl('https://evil.example.com/feed/', ['hdvn.info'])
  );
  assert.throws(() =>
    assertAllowedSourceUrl('https://127.0.0.1/feed/', ['127.0.0.1', 'hdvn.info'])
  );
  assert.throws(() =>
    assertAllowedSourceUrl('https://169.254.169.254/latest/meta-data/', ['hdvn.info'])
  );
});

test('stripHtmlToCleanText strips script/style/tags and decodes Vietnamese & typographic entities', () => {
  const dirty =
    '<![CDATA[<style>.a{color:red}</style><script>alert(1)</script><p>H&#7897;i ngh&#7883; &amp; Tr&#7841;i h&#232; &#8211; H&#272;VN &laquo;2026&raquo;</p>]]>';
  const clean = stripHtmlToCleanText(dirty);
  assert.equal(clean, 'Hội nghị & Trại hè – HĐVN «2026»');
  assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeHttpUrl('https://hdvn.info/bai-1/'), 'https://hdvn.info/bai-1/');
});

test('parseRssOrAtomXml parses RSS 2.0 items, removes unsafe links, and caps excerpts', () => {
  const itemsXml = Array.from({ length: 12 }, (_, idx) => {
    const n = idx + 1;
    return `
      <item>
        <title>Tin s&#7889; ${n} &#8211; Sinh ho&#7841;t &#272;&#7841;o</title>
        <link>https://hdvn.info/bai-${n}/</link>
        <pubDate>Fri, 13 Nov 2026 14:00:00 +0000</pubDate>
        <description><![CDATA[<p>N&#7897;i dung t&#243;m t&#7855;t cho b&#224;i s&#7889; ${n}.</p>]]></description>
      </item>`;
  }).join('\n');
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel>${itemsXml}
    <item><title>Bad XSS link</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;

  const parsed = parseRssOrAtomXml(rss, 'HĐVN');
  assert.equal(parsed.length, 12);
  assert.equal(parsed[0].title, 'Tin số 1 – Sinh hoạt Đạo');
  assert.equal(parsed[0].link, 'https://hdvn.info/bai-1/');
  assert.ok(parsed[0].publishedAt.startsWith('2026-11-13'));
  assert.equal(parsed[0].excerpt, 'Nội dung tóm tắt cho bài số 1.');
});

test('discoverAlternateFeedUrls extracts same-host RSS/Atom links and ignores cross-host or comments feeds', () => {
  const html = `
    <html><head>
      <link rel="alternate" type="application/rss+xml" href="https://hdvn.info/feed/" />
      <link rel="alternate" type="application/rss+xml" href="https://hdvn.info/comments/feed/" />
      <link rel="alternate" type="application/rss+xml" href="https://attacker.tld/feed/" />
    </head></html>`;
  const urls = discoverAlternateFeedUrls(html, 'https://hdvn.info', [
    'hdvn.info',
    'www.hdvn.info',
  ]);
  assert.deepEqual(urls, ['https://hdvn.info/feed/']);
});

test('fetchFeedForSource caches in RAM for 10 minutes and GET /api/feed validates src param', async () => {
  let fetchCount = 0;
  const cache = new FeedCacheStore();
  const sampleXml = `<?xml version="1.0"?><rss version="2.0"><channel>
    <item><title>Bản tin trại</title><link>https://hdvn.info/tin-1/</link><description>Tóm tắt</description></item>
  </channel></rss>`;

  const first = await fetchFeedForSource('hdvn', {
    cache,
    fetchFn: async (url) => {
      fetchCount += 1;
      return { ok: true, status: 200, finalUrl: url, body: sampleXml };
    },
  });
  assert.equal(first.items.length, 1);
  assert.equal(first.cached, false);
  assert.equal(fetchCount, 1);

  const second = await fetchFeedForSource('hdvn', {
    cache,
    fetchFn: async () => {
      fetchCount += 1;
      return { ok: false, status: 500, finalUrl: '', body: '' };
    },
  });
  assert.equal(second.items.length, 1);
  assert.equal(second.cached, true);
  assert.equal(fetchCount, 1);

  const app = express();
  const mockAuth: express.RequestHandler = (_req, _res, next) => next();
  app.use('/api/feed', createFeedRouter({ authMiddleware: mockAuth, cache }));
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  try {
    const badRes = await fetch(`http://127.0.0.1:${port}/api/feed?src=https://evil.com`);
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`http://127.0.0.1:${port}/api/feed?src=hdvn`);
    assert.equal(okRes.status, 200);
    const data = (await okRes.json()) as { ok: boolean; items: unknown[] };
    assert.equal(data.ok, true);
    assert.equal(data.items.length, 1);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});
