import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { TextJobManager } from '../services/text/jobManager.ts';
import {
  ResilienceState,
  type GenerateJsonCandidateFn,
} from '../utils/resilience.ts';
import { createJobsRouter } from './jobs.ts';
import { createTextRouter } from './text.ts';

function startTestServer(
  streamDelayMs = 15,
  generateJsonFn?: GenerateJsonCandidateFn
) {
  const jobManager = new TextJobManager();
  const resilienceState = new ResilienceState();
  const app = express();
  app.use(express.json());

  const fakeAuth: express.RequestHandler = (req, _res, next) => {
    (req as AuthenticatedRequest).user = {
      uid: 'test-user-1',
      email: 'jostaan@gmail.com',
    };
    next();
  };

  app.use(
    '/api/text',
    createTextRouter({
      authMiddleware: fakeAuth,
      jobManager,
      resilienceState,
      getSystemKey: () => 'AIzaFakeSystemKey00000000000',
      pingIntervalMs: 5000,
      generateJsonFn,
      streamFn: async function* ({ signal }) {
        const parts = ['Đoạn một. ', 'Đoạn hai. ', 'Đoạn ba.'];
        for (const part of parts) {
          if (signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          await new Promise((r) => setTimeout(r, streamDelayMs));
          if (signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          yield part;
        }
      },
    })
  );
  app.use('/api/jobs', createJobsRouter(jobManager, fakeAuth));

  const server = http.createServer(app);
  return { app, server, jobManager };
}

test('POST /api/text/stream emits uncompressed NDJSON and GET /api/jobs/:id recovers after client abort', async () => {
  const { server } = startTestServer(40);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const controller = new AbortController();
    const response = await fetch(`${baseUrl}/api/text/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_test_1',
        task: 'outline',
        idea: 'Lễ Tuyên hứa ngành Thiếu cuối tuần này.',
        genreId: 'bc1-tin',
        styleId: 'g1',
      }),
      signal: controller.signal,
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), null);
    assert.match(
      response.headers.get('content-type') ?? '',
      /application\/x-ndjson/
    );

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let jobId = '';
    let firstChunk = '';

    // Read meta + first delta, then abort client fetch mid-stream
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      for (const line of text.split('\n').filter(Boolean)) {
        const evt = JSON.parse(line) as { type: string; jobId?: string; text?: string };
        if (evt.type === 'meta' && evt.jobId) {
          jobId = evt.jobId;
        }
        if (evt.type === 'delta' && evt.text) {
          firstChunk += evt.text;
        }
      }
      if (jobId && firstChunk.length > 0) {
        controller.abort();
        break;
      }
    }

    assert.ok(jobId.startsWith('job_'));
    assert.equal(firstChunk, 'Đoạn một. ');

    // Wait for server background continuation to finish
    await new Promise((r) => setTimeout(r, 180));
    const jobRes = await fetch(`${baseUrl}/api/jobs/${jobId}`);
    assert.equal(jobRes.status, 200);
    const jobData = (await jobRes.json()) as { status: string; result: string };
    assert.equal(jobData.status, 'done');
    assert.equal(jobData.result, 'Đoạn một. Đoạn hai. Đoạn ba.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/jobs/:id/cancel explicitly stops running stream and concurrent 3rd request returns 429', async () => {
  const { server } = startTestServer(120);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const reqPayload = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_conc',
        task: 'draft',
        outline: '1. Mở đầu',
        genreId: 'bc1-tin',
        styleId: 'g1',
      }),
    };

    const r1Promise = fetch(`${baseUrl}/api/text/stream`, reqPayload);
    const r2Promise = fetch(`${baseUrl}/api/text/stream`, reqPayload);
    const [r1, r2] = await Promise.all([r1Promise, r2Promise]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    // 3rd simultaneous request must be rejected with 429
    const r3 = await fetch(`${baseUrl}/api/text/stream`, reqPayload);
    assert.equal(r3.status, 429);

    // Read meta jobId from r1 and explicitly cancel it
    const reader = r1.body!.getReader();
    const firstRead = await reader.read();
    const lines = new TextDecoder()
      .decode(firstRead.value)
      .split('\n')
      .filter(Boolean);
    const metaEvt = JSON.parse(lines[0]) as { jobId: string };

    const cancelRes = await fetch(`${baseUrl}/api/jobs/${metaEvt.jobId}/cancel`, {
      method: 'POST',
    });
    assert.equal(cancelRes.status, 200);
    const cancelJson = (await cancelRes.json()) as { ok: boolean; status: string };
    assert.equal(cancelJson.status, 'cancelled');

    // Drain streams cleanly
    await Promise.all([reader.cancel(), r2.body!.cancel()]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/text/recommend-voice validates input, returns optimal voice + validated cast recommendations', async () => {
  let lastUserPrompt = '';
  const { server } = startTestServer(10, async ({ userPrompt }) => {
    lastUserPrompt = userPrompt;
    if (userPrompt.includes('Lan:') || userPrompt.includes('"Lan"')) {
      return JSON.stringify({
        recommendedVoiceId: 'bich-ngoc',
        recommendedVoiceMode: 'alternate',
        reasonVi: 'Đối thoại sôi nổi hợp giọng nữ sáng rõ thuyết minh.',
        castRecommendations: [
          {
            speaker: 'Lan',
            voicePresetId: 'bich-ngoc',
            voiceMode: 'default',
            reasonVi: 'Giọng nữ sáng rõ giàu biểu cảm.',
          },
          {
            speaker: 'Minh',
            voicePresetId: 'van-son',
            // van-son does not have alternate mode -> server must clamp to default!
            voiceMode: 'alternate',
            reasonVi: 'Giọng nam thân mật vui tươi.',
          },
          {
            speaker: 'Nhân vật bịa',
            voicePresetId: 'dat-phi',
            voiceMode: 'default',
            reasonVi: 'Không có trong kịch bản nên phải bị lọc bỏ.',
          },
        ],
      });
    }
    return JSON.stringify({
      recommendedVoiceId: 'kim-tien',
      recommendedVoiceMode: 'alternate', // kim-tien has no alternate -> must clamp to default!
      reasonVi: 'Bản tin chuẩn mực hợp giọng phát thanh viên miền Bắc.',
      castRecommendations: [],
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const emptyRes = await fetch(`${baseUrl}/api/text/recommend-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Trống', text: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    // 1. Single-speaker news article
    const singleRes = await fetch(`${baseUrl}/api/text/recommend-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Tin lễ Tuyên hứa',
        genreId: 'bc1-tin',
        styleId: 'g1',
        text: 'Tối thứ Bảy, Thiếu đoàn tổ chức lễ Tuyên hứa dưới cờ.',
      }),
    });
    assert.equal(singleRes.status, 200);
    const singleJson = (await singleRes.json()) as {
      ok: boolean;
      recommendedVoiceId: string;
      recommendedVoiceLabel: string;
      recommendedVoiceMode: string;
      castRecommendations: unknown[];
    };
    assert.equal(singleJson.ok, true);
    assert.equal(singleJson.recommendedVoiceId, 'kim-tien');
    assert.equal(singleJson.recommendedVoiceLabel, 'Kim Tiến');
    assert.equal(singleJson.recommendedVoiceMode, 'default');
    assert.deepEqual(singleJson.castRecommendations, []);
    assert.ok(lastUserPrompt.includes('Tin'));

    // 2. Multi-speaker dialogue script
    const multiRes = await fetch(`${baseUrl}/api/text/recommend-voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Chuyện lửa trại',
        genreId: 'bc5-ky',
        styleId: 'g4',
        text: 'Lan: Chào cả Đội nhé!\nMinh: Hôm nay đốt lửa trại vui quá.',
      }),
    });
    assert.equal(multiRes.status, 200);
    const multiJson = (await multiRes.json()) as {
      recommendedVoiceId: string;
      recommendedVoiceMode: string;
      isMultiSpeaker: boolean;
      castRecommendations: Array<{
        speaker: string;
        voicePresetId: string;
        voiceMode: string;
      }>;
    };
    assert.equal(multiJson.isMultiSpeaker, true);
    assert.equal(multiJson.recommendedVoiceId, 'bich-ngoc');
    assert.equal(multiJson.recommendedVoiceMode, 'alternate');
    assert.equal(multiJson.castRecommendations.length, 2);
    assert.equal(multiJson.castRecommendations[0].speaker, 'Lan');
    assert.equal(multiJson.castRecommendations[1].speaker, 'Minh');
    assert.equal(multiJson.castRecommendations[1].voiceMode, 'default');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/text/stream uses LOW thinkingLevel override and includes partialText on mid-stream error', async () => {
  const seenOverrides: Array<string | undefined> = [];
  const jobManager = new TextJobManager();
  const app = express();
  app.use(express.json());

  const fakeAuth: express.RequestHandler = (req, _res, next) => {
    (req as AuthenticatedRequest).user = {
      uid: 'test-user-partial',
      email: 'jostaan@gmail.com',
    };
    next();
  };

  app.use(
    '/api/text',
    createTextRouter({
      authMiddleware: fakeAuth,
      jobManager,
      resilienceState: new ResilienceState(),
      getSystemKey: () => 'AIzaFakeSystemKey00000000000',
      streamFn: async function* ({ thinkingLevelOverride }) {
        seenOverrides.push(thinkingLevelOverride);
        yield '1. Mở đầu câu chuyện. ';
        yield '2. Nội dung chính đang viết dở';
        throw new Error('ECONNRESET mid-stream');
      },
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/text/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_partial_1',
        task: 'outline',
        idea: 'Chuyến đi bộ định hướng đầu năm của Đội Sói.',
        genreId: 'bc1-tin',
        styleId: 'g1',
      }),
    });

    assert.equal(response.status, 200);
    const raw = await response.text();
    const events = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>);

    const errorEvt = events.find((e) => e.type === 'error');
    assert.ok(errorEvt, 'Should emit error event');
    assert.equal(errorEvt?.code, 'STREAM_INTERRUPTED');
    assert.equal(
      errorEvt?.partialText,
      '1. Mở đầu câu chuyện. 2. Nội dung chính đang viết dở'
    );
    assert.equal(seenOverrides[0], 'LOW');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
