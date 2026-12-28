import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { feedRouter } from '../server/routes/feed.ts';
import { healthRouter } from '../server/routes/health.ts';
import { ideasRouter } from '../server/routes/ideas.ts';
import { jobsRouter } from '../server/routes/jobs.ts';
import { keyRouter } from '../server/routes/key.ts';
import { metaRouter } from '../server/routes/meta.ts';
import { textRouter } from '../server/routes/text.ts';
import { ttsRouter } from '../server/routes/tts.ts';
import { workflowRouter } from '../server/routes/workflow.ts';
import {
  assertAllowedSourceUrl,
  FEED_SOURCES,
  isPrivateOrDisallowedHost,
} from '../server/services/feedService.ts';
import { parseAllowlist } from '../server/utils/allowlist.ts';
import { redactKeysFromText } from '../server/utils/keyCrypto.ts';

function createProductionLikeApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/feed', feedRouter);
  app.use('/api/health', healthRouter);
  app.use('/api/ideas', ideasRouter);
  app.use('/api/key', keyRouter);
  app.use('/api/meta', metaRouter);
  app.use('/api/text', textRouter);
  app.use('/api/tts', ttsRouter);
  app.use('/api/jobs', jobsRouter);
  app.use('/api/workflow', workflowRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy endpoint API yêu cầu.' });
  });
  return app;
}

const PROTECTED_ENDPOINTS: ReadonlyArray<{
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
}> = [
  { method: 'GET', path: '/api/health' },
  { method: 'GET', path: '/api/meta/genres' },
  { method: 'GET', path: '/api/meta/styles' },
  { method: 'GET', path: '/api/meta/glossary-seed' },
  { method: 'GET', path: '/api/meta/ideas' },
  { method: 'GET', path: '/api/feed?src=hdvn' },
  { method: 'POST', path: '/api/key/check', body: { slotIndex: 0 } },
  { method: 'POST', path: '/api/ideas/suggest', body: { topic: 'Lửa trại' } },
  {
    method: 'POST',
    path: '/api/text/stream',
    body: { contentId: 'c1', task: 'outline', title: 'Test' },
  },
  {
    method: 'POST',
    path: '/api/text/recommend-voice',
    body: { text: 'Đội trưởng tập hợp đoàn sinh dưới cờ.' },
  },
  { method: 'GET', path: '/api/jobs/test-job-id' },
  { method: 'POST', path: '/api/jobs/test-job-id/cancel', body: {} },
  { method: 'GET', path: '/api/tts/voices' },
  { method: 'POST', path: '/api/tts/plan', body: { contentId: 'c1', text: 'Xin chào' } },
  { method: 'POST', path: '/api/tts/voice-sample', body: { voicePresetId: 'sg-van-son' } },
  {
    method: 'POST',
    path: '/api/tts/segment',
    body: { contentId: 'c1', segmentIndex: 0, text: 'Xin chào' },
  },
  {
    method: 'POST',
    path: '/api/workflow/create',
    body: { idea: 'Ý tưởng bài viết Hướng đạo mẫu để kiểm thử bảo mật' },
  },
];

test('P9-C: Every /api/* endpoint enforces auth (401 without token or invalid Bearer) and sends security headers', async () => {
  const app = createProductionLikeApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    for (const ep of PROTECTED_ENDPOINTS) {
      const noAuthRes = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(noAuthRes.status, 401, `${ep.method} ${ep.path} without auth must return 401`);
      assert.equal(noAuthRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(
        noAuthRes.headers.get('referrer-policy'),
        'strict-origin-when-cross-origin'
      );
      assert.equal(noAuthRes.headers.get('x-powered-by'), null);

      const badTokenRes = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          Authorization: 'Bearer invalid.jwt.token',
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(
        badTokenRes.status,
        401,
        `${ep.method} ${ep.path} with invalid Bearer token must return 401`
      );
      const errJson = (await badTokenRes.json()) as { error?: string };
      assert.ok(
        typeof errJson.error === 'string' && errJson.error.length > 0,
        `${ep.method} ${ep.path} should return Vietnamese error message`
      );
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P9-C: SSRF protection rejects non-HTTPS, loopback, private IPs, metadata endpoints, and unapproved hosts', () => {
  const allowedHosts = FEED_SOURCES.hdvn.allowedHosts;

  assert.throws(
    () => assertAllowedSourceUrl('http://huongdaovietnam.com/feed/', allowedHosts),
    /HTTPS/
  );
  assert.throws(
    () => assertAllowedSourceUrl('https://localhost/admin', allowedHosts),
    /cho phép/
  );
  assert.throws(
    () => assertAllowedSourceUrl('https://127.0.0.1/secret', allowedHosts),
    /cho phép/
  );
  assert.throws(
    () => assertAllowedSourceUrl('https://169.254.169.254/latest/meta-data/', allowedHosts),
    /cho phép/
  );
  assert.throws(
    () => assertAllowedSourceUrl('https://10.0.0.5/internal', allowedHosts),
    /cho phép/
  );
  assert.throws(
    () => assertAllowedSourceUrl('https://evil-example.com/feed', allowedHosts),
    /cho phép/
  );

  assert.equal(isPrivateOrDisallowedHost('192.168.1.1'), true);
  assert.equal(isPrivateOrDisallowedHost('[::1]'), true);
  assert.equal(isPrivateOrDisallowedHost('service.internal'), true);

  const okUrl = assertAllowedSourceUrl('https://hdvn.info/feed/', allowedHosts);
  assert.equal(okUrl.hostname, 'hdvn.info');
});

test('P9-C: Allowlist denies empty/unset list (fail-closed) and redacts API keys from logs/errors', () => {
  assert.deepEqual(parseAllowlist('').emails, []);
  assert.deepEqual(parseAllowlist(undefined).emails, []);

  const parsed = parseAllowlist('Jostaan@Gmail.com, hdsnonnuoc@gmail.com');
  assert.deepEqual(parsed.emails, ['jostaan@gmail.com', 'hdsnonnuoc@gmail.com']);
  assert.equal(parsed.emails.includes('stranger@gmail.com'), false);

  const sampleSecret = 'AIzaSyTestSecretKeyNeverLeak12345';
  const redacted = redactKeysFromText(
    `Error calling Gemini with key ${sampleSecret} on slot 1`,
    [sampleSecret]
  );
  assert.equal(redacted.includes(sampleSecret), false);
  assert.equal(redacted.includes('AIza'), false);
});
