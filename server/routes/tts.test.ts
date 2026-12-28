import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createTtsRouter } from './tts.ts';
import { ResilienceState } from '../utils/resilience.ts';

function makeValidWavBuffer(durationMs = 500): Buffer {
  const sampleRate = 24_000;
  const numSamples = Math.floor((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 4, 'ascii');
  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

async function withServer(
  router: express.Router,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/tts', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const mockAuth: express.RequestHandler = (req, _res, next) => {
  (req as unknown as { user: { uid: string; email: string } }).user = {
    uid: 'user_test_1',
    email: 'jostaan@gmail.com',
  };
  next();
};

test('POST /api/tts/plan computes deterministic segment count and audioId without calling TTS', async () => {
  let ttsCalls = 0;
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async () => {
      ttsCalls += 1;
      return { audioBytes: makeValidWavBuffer(), mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    const body = {
      contentId: 'cnt_plan_1',
      voicePresetId: 'van-son',
      text: 'Đoạn thứ nhất khá ngắn. '.repeat(25) + '\n\n' + 'Đoạn thứ hai dài hơn. '.repeat(35),
    };
    const r1 = await fetch(`${baseUrl}/api/tts/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(r1.status, 200);
    const p1 = (await r1.json()) as {
      audioId: string;
      segments: number;
      segmentCharCounts: number[];
    };
    assert.ok(p1.segments >= 2);
    assert.ok(p1.segmentCharCounts[0] <= 900);
    assert.equal(ttsCalls, 0);
  });
});

test('POST /api/tts/segment caches completed segment so 2nd call only invokes TTS once, even if 1st client disconnects', async () => {
  let ttsCalls = 0;
  let releaseTts: (() => void) | null = null;
  const wav = makeValidWavBuffer(400);

  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async ({ signal }) => {
      ttsCalls += 1;
      assert.equal(signal.aborted, false);
      await new Promise<void>((resolve) => {
        releaseTts = resolve;
      });
      return { audioBytes: wav, mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    const payload = {
      contentId: 'cnt_cache_1',
      voicePresetId: 'van-son',
      segmentIndex: 0,
      text: 'Một câu kiểm thử ngắn gọn cho Tòa soạn Huệ Tím.',
    };

    // Start first request and abort client mid-flight
    const clientAbort = new AbortController();
    const req1 = fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: clientAbort.signal,
    }).catch(() => null);

    // Wait until ttsGenerateFn is entered
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(ttsCalls, 1);

    // Client disconnects! Server handler must NOT cancel synthesis
    clientAbort.abort();
    await req1;

    // Allow TTS synthesis to finish and enter cache
    releaseTts?.();
    await new Promise((r) => setTimeout(r, 40));

    // Second call for the same segment must return from cache with X-Cache-Hit: 1 and NO new TTS call
    const res2 = await fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.headers.get('x-cache-hit'), '1');
    assert.equal(ttsCalls, 1);
    const bytes = new Uint8Array(await res2.arrayBuffer());
    assert.ok(bytes.length > 500);
  });
});

test('POST /api/tts/segment enforces single-model lock and returns MODEL_LOCKED_EXHAUSTED when lockedModel hits 429', async () => {
  const modelsTried: string[] = [];
  const state = new ResilienceState();

  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: state,
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async ({ candidate }) => {
      modelsTried.push(candidate.model);
      if (candidate.model === 'gemini-3.8-flash-tts') {
        const err = new Error('RESOURCE_EXHAUSTED 429') as Error & { status: number };
        err.status = 429;
        throw err;
      }
      return { audioBytes: makeValidWavBuffer(300), mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    // Locked to gemini-3.8-flash-tts -> must NOT silently fall back to lite model inside same audio!
    const resLocked = await fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_lock_1',
        segmentIndex: 0,
        text: 'Đoạn cần giữ cùng model.',
        lockedModel: 'gemini-3.8-flash-tts',
      }),
    });
    assert.equal(resLocked.status, 429);
    const errJson = (await resLocked.json()) as { code: string; lockedModel: string };
    assert.equal(errJson.code, 'MODEL_LOCKED_EXHAUSTED');
    assert.equal(errJson.lockedModel, 'gemini-3.8-flash-tts');
    assert.deepEqual(modelsTried, ['gemini-3.8-flash-tts']);

    // Now user clicks "Tạo lại bằng model kế" -> excludeModels: ['gemini-3.8-flash-tts']
    const resNext = await fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_lock_1',
        segmentIndex: 0,
        text: 'Đoạn cần giữ cùng model.',
        excludeModels: ['gemini-3.8-flash-tts'],
      }),
    });
    assert.equal(resNext.status, 200);
    assert.equal(resNext.headers.get('x-model'), 'gemini-3.8-flash-lite-tts');
  });
});

test('POST /api/tts/segment returns 429 TTS_BUSY when user runs two different segment requests concurrently', async () => {
  let releaseFirst: (() => void) | null = null;
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async () => {
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      return { audioBytes: makeValidWavBuffer(300), mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    const p1 = fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_busy_1',
        segmentIndex: 0,
        text: 'Đoạn đầu tiên.',
      }),
    });
    await new Promise((r) => setTimeout(r, 40));

    const p2 = await fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_busy_2',
        segmentIndex: 0,
        text: 'Đoạn khác.',
      }),
    });
    assert.equal(p2.status, 429);
    const err2 = (await p2.json()) as { code: string };
    assert.equal(err2.code, 'TTS_BUSY');

    releaseFirst?.();
    const res1 = await p1;
    assert.equal(res1.status, 200);
  });
});

test('GET /api/tts/voices returns 10 regional voices with separated Voice Design & style metadata (no API temperature)', async () => {
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/tts/voices`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      defaultVoicePresetId: string;
      prebuiltVoices: string[];
      sampleText: string;
      voices: Array<{
        id: string;
        region: string;
        verificationLabel: string;
        pitchTimbre: string;
        cadenceControlVi: string;
        voiceDesignPrompt: string;
        deliveryStylePrompt: string;
        temperature?: number;
      }>;
    };
    assert.equal(data.voices.length, 10);
    assert.equal(data.voices[0].id, data.defaultVoicePresetId);
    assert.equal(data.voices[0].id, 'van-son');
    assert.equal(data.voices[0].region, 'Sài Gòn');
    assert.equal(data.voices[0].verificationLabel, 'CHƯA NGHE');
    assert.ok(data.voices[0].pitchTimbre.length > 0);
    assert.ok(data.voices[0].cadenceControlVi.length > 0);
    assert.ok(data.voices[0].voiceDesignPrompt.length > 20);
    assert.ok(data.voices[0].deliveryStylePrompt.length > 20);
    assert.equal('referenceTempRange' in data.voices[0], false);
    assert.equal(data.voices[0].temperature, undefined);
    assert.equal(data.prebuiltVoices.length, 30);
    assert.ok(data.prebuiltVoices.includes('Kore'));
    assert.ok(data.sampleText.includes('Huệ Tím'));
  });
});

test('POST /api/tts/plan resolves genre rhythm, voice overrides, voiceMode, and spokenPreview with pronunciation dictionary', async () => {
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/tts/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_p7_plan',
        voicePresetId: 'hoang-phu-ngoc-tuong',
        genreId: 'bc1-tin',
        voiceOverrides: { 'hoang-phu-ngoc-tuong': 'Charon' },
        text: 'Tin mới từ HĐVN về trại hè.',
        pronunciation: [{ term: 'HĐVN', spoken: 'Hướng đạo Việt Nam' }],
      }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      voiceName: string;
      rhythmId: string;
      rhythmLabel: string;
      spokenPreview: string;
      pronunciationHash: string;
    };
    assert.equal(data.voiceName, 'Charon');
    assert.equal(data.rhythmId, 'nhanh-gon');
    assert.equal(data.rhythmLabel, 'Nhanh gọn');
    assert.ok(data.spokenPreview.includes('Hướng đạo Việt Nam'));
    assert.notEqual(data.pronunciationHash, 'none');

    const resNormal = await fetch(`${baseUrl}/api/tts/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_nnn_mode',
        voicePresetId: 'nguyen-ngoc-ngan',
        voiceMode: 'default',
        text: 'Đêm lửa trại giữa rừng thông.',
      }),
    });
    const resSuspense = await fetch(`${baseUrl}/api/tts/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_nnn_mode',
        voicePresetId: 'nguyen-ngoc-ngan',
        voiceMode: 'alternate',
        text: 'Đêm lửa trại giữa rừng thông.',
      }),
    });
    const pNormal = (await resNormal.json()) as { audioId: string; voiceMode: string };
    const pSuspense = (await resSuspense.json()) as { audioId: string; voiceMode: string };
    assert.equal(pNormal.voiceMode, 'default');
    assert.equal(pSuspense.voiceMode, 'alternate');
    assert.notEqual(pNormal.audioId, pSuspense.audioId);
  });
});

test('POST /api/tts/voice-sample synthesizes once per unique sample and hits RAM cache on repeat', async () => {
  let ttsCalls = 0;
  let capturedText = '';
  let capturedStyle = '';
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async (params) => {
      ttsCalls += 1;
      capturedText = params.text;
      capturedStyle = params.stylePrompt;
      assert.equal('temperature' in params, false);
      return { audioBytes: makeValidWavBuffer(400), mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    const r1 = await fetch(`${baseUrl}/api/tts/voice-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        voicePresetId: 'kim-tien',
        spokenText: 'Hướng đạo Việt Nam <chuckle><short pause> Bản tin sáng.',
      }),
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('x-cache-hit'), '0');
    assert.equal(ttsCalls, 1);
    assert.equal(capturedText.includes('<chuckle>'), false);
    assert.equal(capturedText.includes('<short pause>'), true);
    assert.ok(capturedStyle.includes('disciplined broadcast delivery'));

    const r2 = await fetch(`${baseUrl}/api/tts/voice-sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        voicePresetId: 'kim-tien',
        spokenText: 'Hướng đạo Việt Nam <chuckle><short pause> Bản tin sáng.',
      }),
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('x-cache-hit'), '1');
    assert.equal(ttsCalls, 1);
  });
});

test('POST /api/tts/plan and /segment synthesize each dialogue turn with its assigned character voice and castOverrides', async () => {
  const calls: Array<{ voiceName: string; stylePrompt: string; text: string }> = [];
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async (params) => {
      calls.push({
        voiceName: params.voiceName,
        stylePrompt: params.stylePrompt,
        text: params.text,
      });
      return { audioBytes: makeValidWavBuffer(350), mimeType: 'audio/wav' };
    },
  });

  const scriptText = [
    '[Nhạc hiệu mở đầu 3s]',
    'Vân Sơn: Chào bạn đến với lửa trại <chuckle>!',
    'Vân Sơn: Hôm nay chúng ta có khách mời đặc biệt.',
    'Bích Ngọc: Dạ em chào anh <giggle>! Rất vui được góp mặt.',
    'Trưởng An: Các em nhớ mang theo túi sơ cấp cứu nhé.',
  ].join('\n');

  await withServer(router, async (baseUrl) => {
    const castOverrides = {
      'Trưởng An': { voicePresetId: 'dat-phi', voiceMode: 'alternate' },
    };

    const planRes = await fetch(`${baseUrl}/api/tts/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_multi_1',
        voicePresetId: 'van-son',
        castOverrides,
        text: scriptText,
      }),
    });
    assert.equal(planRes.status, 200);
    const planJson = (await planRes.json()) as {
      segments: number;
      dialogueAnalysis: { isMultiSpeaker: boolean; cast: Array<{ speaker: string; voicePresetId: string }> };
      segmentSpeakers: Array<{ speaker: string; voicePresetId: string; voiceMode: string; voiceName: string }>;
      spokenPreview: string;
    };

    assert.equal(planJson.dialogueAnalysis.isMultiSpeaker, true);
    assert.equal(planJson.segments, 3);
    assert.equal(planJson.segmentSpeakers[0].voicePresetId, 'van-son');
    assert.equal(planJson.segmentSpeakers[1].voicePresetId, 'bich-ngoc');
    assert.equal(planJson.segmentSpeakers[2].voicePresetId, 'dat-phi');
    assert.equal(planJson.segmentSpeakers[2].voiceMode, 'alternate');
    assert.equal(planJson.spokenPreview.includes('Vân Sơn:'), false);
    assert.equal(planJson.spokenPreview.includes('Bích Ngọc:'), false);
    assert.equal(planJson.spokenPreview.includes('Trưởng An:'), false);

    for (let i = 0; i < planJson.segments; i += 1) {
      const segRes = await fetch(`${baseUrl}/api/tts/segment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentId: 'cnt_multi_1',
          voicePresetId: 'van-son',
          castOverrides,
          segmentIndex: i,
          text: scriptText,
        }),
      });
      assert.equal(segRes.status, 200);
    }

    assert.equal(calls.length, 3);
    assert.notEqual(calls[0].voiceName, calls[1].voiceName);
    assert.notEqual(calls[1].voiceName, calls[2].voiceName);
    assert.ok(calls[0].text.includes('<chuckle>'));
    assert.equal(calls[0].text.includes('Vân Sơn'), false);
    assert.ok(calls[1].text.includes('<giggle>'));
    assert.equal(calls[1].text.includes('Bích Ngọc'), false);
    assert.equal(calls[2].text.includes('Trưởng An'), false);
  });
});

test('POST /api/tts/segment forwards per-part styledParts cues when emotion shifts mid-segment', async () => {
  let capturedStyledParts: readonly { text: string; stylePrompt: string }[] = [];
  const router = createTtsRouter({
    authMiddleware: mockAuth,
    resilienceState: new ResilienceState(),
    getSystemKey: () => 'AIzaSysKey12345678901234567890',
    ttsGenerateFn: async (params) => {
      capturedStyledParts = params.styledParts ?? [];
      return { audioBytes: makeValidWavBuffer(350), mimeType: 'audio/wav' };
    },
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/tts/segment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: 'cnt_emotion_parts',
        voicePresetId: 'bich-ngoc',
        segmentIndex: 0,
        text: 'Cả đội vui vẻ kể chuyện. <whispers> Nhưng rồi mọi người im lặng lắng nghe tiếng gió.',
      }),
    });
    assert.equal(res.status, 200);
    assert.equal(capturedStyledParts.length, 2);
    assert.equal(capturedStyledParts[0].stylePrompt.includes('Shift for this segment:'), false);
    assert.ok(capturedStyledParts[1].stylePrompt.includes('quiet, hushed and intimate'));
  });
});


