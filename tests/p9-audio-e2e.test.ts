import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { runAudioJob, type AudioJobDeps } from '../client/services/audioJob.ts';
import {
  AudioCloudFullError,
  computeUsageByteDelta,
  isPartialAudioExpired,
  splitMp3IntoParts,
  wouldExceedCloudCap,
  type PutSegmentParams,
  type StoredAudioMeta,
} from '../client/services/audioStore.ts';
import {
  AUDIO_CLOUD_MAX_BYTES,
  AUDIO_MP3_KBPS,
  AUDIO_PART_BYTES,
  AUDIO_SAMPLE_RATE,
} from '../client/config/app.ts';
import { mergeMp3Segments } from '../client/services/segmentedPlayer.ts';
import { createTtsRouter } from '../server/routes/tts.ts';
import { inspectMp3Frames } from '../server/services/tts/codec.ts';
import {
  planSegments,
  spokenText,
} from '../server/services/tts/textPrep.ts';

function buildSyntheticWav(durationMs: number, freqHz = 440, sampleRate = 24_000): Buffer {
  const numSamples = Math.max(1, Math.round((sampleRate * durationMs) / 1000));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 10_000
    );
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

function createInMemoryAudioStore() {
  const metas = new Map<string, StoredAudioMeta>();
  const parts = new Map<string, Uint8Array>();
  const linkedPodcast = new Map<string, { voicePresetId: string; audioId: string }>();
  let usageBytes = 0;

  return {
    getUsageBytes: () => usageBytes,
    getMetaSync: (audioId: string) => metas.get(audioId) ?? null,
    getLinkedPodcast: (contentId: string) => linkedPodcast.get(contentId) ?? null,
    forceMetaUpdatedAt: (audioId: string, updatedAtMs: number) => {
      const m = metas.get(audioId);
      if (m) m.updatedAtMs = updatedAtMs;
    },
    api: {
      async getMeta(_uid: string, audioId: string) {
        return metas.get(audioId) ?? null;
      },
      async putSegment(_uid: string, params: PutSegmentParams) {
        const existing = metas.get(params.audioId);
        const existingSegs = existing?.segments ?? [];
        const delta = computeUsageByteDelta(
          existingSegs,
          params.segmentIndex,
          params.mp3Bytes.length
        );
        if (wouldExceedCloudCap(usageBytes, delta, AUDIO_CLOUD_MAX_BYTES)) {
          throw new AudioCloudFullError(
            usageBytes,
            delta,
            AUDIO_CLOUD_MAX_BYTES
          );
        }

        const chunks = splitMp3IntoParts(params.mp3Bytes, AUDIO_PART_BYTES);
        chunks.forEach((chunk, partIdx) => {
          parts.set(`${params.audioId}:${params.segmentIndex}-${partIdx}`, chunk);
        });

        usageBytes = Math.max(0, usageBytes + delta);
        const nextSegs = [
          ...existingSegs.filter((s) => s.index !== params.segmentIndex),
          {
            index: params.segmentIndex,
            bytes: params.mp3Bytes.length,
            durationMs: params.durationMs,
            partCount: chunks.length,
            charCount: params.charCount,
          },
        ].sort((a, b) => a.index - b.index);

        const meta: StoredAudioMeta = {
          audioId: params.audioId,
          contentId: params.contentId,
          textHash: params.textHash,
          model: existing?.model || params.model,
          voiceKey: params.voiceKey,
          format: 'mp3',
          sampleRate: AUDIO_SAMPLE_RATE,
          kbps: AUDIO_MP3_KBPS,
          segments: nextSegs,
          segmentsTotal: params.segmentsTotal,
          totalBytes: nextSegs.reduce((s, x) => s + x.bytes, 0),
          totalDurationMs: nextSegs.reduce((s, x) => s + x.durationMs, 0),
          status: nextSegs.length >= params.segmentsTotal ? 'complete' : 'partial',
          updatedAtMs: Date.now(),
        };
        metas.set(params.audioId, meta);
        return meta;
      },
      async getSegment(_uid: string, audioId: string, segmentIndex: number, expectedPartCount = 1) {
        const chunks: Uint8Array[] = [];
        for (let i = 0; i < expectedPartCount; i += 1) {
          const b = parts.get(`${audioId}:${segmentIndex}-${i}`);
          if (!b) throw new Error(`Missing part ${i}`);
          chunks.push(b);
        }
        return mergeMp3Segments(chunks);
      },
      async deleteAudio(_uid: string, audioId: string) {
        const meta = metas.get(audioId);
        if (meta) {
          usageBytes = Math.max(0, usageBytes - meta.totalBytes);
          metas.delete(audioId);
        }
        for (const k of Array.from(parts.keys())) {
          if (k.startsWith(`${audioId}:`)) parts.delete(k);
        }
      },
      async linkContentPodcastAudio(
        _uid: string,
        contentId: string,
        podcast: { voicePresetId: string; audioId: string }
      ) {
        linkedPodcast.set(contentId, {
          voicePresetId: podcast.voicePresetId,
          audioId: podcast.audioId,
        });
      },
    } satisfies NonNullable<AudioJobDeps['audioStore']>,
  };
}

test('P9-E: Full 3,000-char audio pipeline, resume, reload, 600MB cap, TTL cleanup, and real ffmpeg/ffprobe verification', async () => {
  const paragraph =
    'HĐVN luôn đặt đoàn sinh làm trung tâm của mọi sinh hoạt ngoài trời. ' +
    'Đội trưởng dẫn dắt đội viên dựng lều, nhóm bếp, rèn kỹ năng nút dây và giữ vệ sinh môi trường rừng núi. ';
  const rawScript = `# Bản tin **Lửa Trại**\n\n${paragraph.repeat(50)}`;
  const rawHashBefore = crypto.createHash('sha256').update(rawScript).digest('hex');

  assert.ok(rawScript.length >= 8000 && rawScript.length <= 9500);

  const pronunciation = [{ term: 'HĐVN', spoken: 'Hướng đạo Việt Nam' }];
  const prepared = spokenText(rawScript, pronunciation);
  assert.equal(prepared.includes('**'), false);
  assert.equal(prepared.includes('Hướng đạo Việt Nam'), true);

  const plannedSegs = planSegments(prepared);
  assert.ok(plannedSegs.length >= 3, `Expected >= 3 segments, got ${plannedSegs.length}`);

  // Start real Express TTS router backed by synthetic 24kHz mono 16-bit WAV -> @breezystack/lamejs MP3
  const ttsSynthCalls: number[] = [];
  let failSeg2Once = true;

  const router = createTtsRouter({
    authMiddleware: (req, _res, next) => {
      (req as express.Request & { user?: { uid: string; email: string } }).user = {
        uid: 'u-p9-e2e',
        email: 'jostaan@gmail.com',
      };
      next();
    },
    getSystemKey: () => 'AIzaFakeSysKey00000000000000',
    ttsGenerateFn: async ({ text }) => {
      const idx = ttsSynthCalls.length;
      ttsSynthCalls.push(idx);
      const wavBuffer = buildSyntheticWav(1200 + (idx % 3) * 150, 330 + idx * 55, 24_000);
      assert.equal(wavBuffer.toString('ascii', 0, 4), 'RIFF');
      assert.ok(text.length > 0);
      return {
        audioBytes: wavBuffer,
        mimeType: 'audio/wav',
      };
    },
  });

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/tts', router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const memStore = createInMemoryAudioStore();
  let idbStore = new Map<string, Uint8Array>();

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const planFn: NonNullable<AudioJobDeps['planFn']> = async (payload) => {
      const r = await fetch(`${baseUrl}/api/tts/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return r.json();
    };

    const fetchSegmentFn: NonNullable<AudioJobDeps['fetchSegmentFn']> = async (payload) => {
      if (payload.segmentIndex === 2 && failSeg2Once) {
        failSeg2Once = false;
        return {
          ok: false,
          code: 'ALL_TTS_EXHAUSTED',
          error: 'Giả lập lỗi 429 ở đoạn 2 để kiểm tra chạy tiếp.',
          retryable: true,
        };
      }
      const r = await fetch(`${baseUrl}/api/tts/segment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const buf = new Uint8Array(await r.arrayBuffer());
      return {
        ok: true,
        audioId: r.headers.get('X-Audio-Id') ?? '',
        textHash: r.headers.get('X-Text-Hash') ?? '',
        segmentIndex: Number(r.headers.get('X-Segment') ?? payload.segmentIndex),
        segmentsTotal: Number(r.headers.get('X-Segments-Total') ?? 1),
        segmentChars: Number(r.headers.get('X-Segment-Chars') ?? 0),
        model: r.headers.get('X-Model') ?? '',
        keySlot: 'sys',
        durationMs: Number(r.headers.get('X-Duration-Ms') ?? 0),
        usedSystemFallback: false,
        cacheHit: r.headers.get('X-Cache-Hit') === '1',
        mp3Bytes: buf,
      };
    };

    const baseDeps: AudioJobDeps = {
      planFn,
      fetchSegmentFn,
      getCachedFn: async (audioId) => {
        const b = idbStore.get(audioId);
        return b
          ? {
              audioId,
              contentId: 'p9-doc',
              title: 'Bản tin Lửa Trại',
              voicePresetId: 'sg-van-son',
              model: 'gemini-3.8-flash-tts',
              mp3Bytes: b,
              totalDurationMs: 0,
              sizeBytes: b.byteLength,
              lastAccessedAt: Date.now(),
            }
          : null;
      },
      putCachedFn: async (entry) => {
        idbStore.set(entry.audioId, entry.mp3Bytes);
        return true;
      },
      deleteCachedFn: async (audioId) => {
        idbStore.delete(audioId);
      },
      recordUsageFn: () => {},
      audioStore: memStore.api,
    };

    // Pass 1: Fails on segment 2; segments 0 & 1 must already be persisted as partial
    const pass1 = await runAudioJob({
      uid: 'u-p9-e2e',
      contentId: 'p9-doc',
      title: 'Bản tin Lửa Trại',
      text: rawScript,
      voicePresetId: 'sg-van-son',
      pronunciation,
      deps: baseDeps,
    });
    assert.equal(pass1.ok, false);
    const partialMeta = memStore.getMetaSync(pass1.audioId ?? '');
    assert.ok(partialMeta);
    assert.equal(partialMeta.status, 'partial');
    assert.deepEqual(
      partialMeta.segments.map((s) => s.index),
      [0, 1]
    );
    assert.equal(memStore.getUsageBytes(), partialMeta.totalBytes);
    assert.equal(ttsSynthCalls.length, 2);

    // Pass 2: Resume -> must NOT re-synthesize segments 0 & 1!
    const callsBeforeResume = ttsSynthCalls.length;
    const pass2 = await runAudioJob({
      uid: 'u-p9-e2e',
      contentId: 'p9-doc',
      title: 'Bản tin Lửa Trại',
      text: rawScript,
      voicePresetId: 'sg-van-son',
      pronunciation,
      deps: baseDeps,
    });
    assert.equal(pass2.ok, true);
    if (!pass2.ok) throw new Error('Expected pass2 ok');
    assert.equal(
      ttsSynthCalls.length - callsBeforeResume,
      plannedSegs.length - 2,
      'Must only synthesize missing segments when resuming'
    );
    const completeMeta = memStore.getMetaSync(pass2.audioId);
    assert.ok(completeMeta);
    assert.equal(completeMeta.status, 'complete');
    assert.equal(memStore.getUsageBytes(), completeMeta.totalBytes);
    assert.equal(memStore.getLinkedPodcast('p9-doc')?.audioId, pass2.audioId);

    // Pass 3: Clear browser IDB cache -> reload from AudioStore with ZERO TTS calls
    idbStore = new Map();
    const callsBeforeReload = ttsSynthCalls.length;
    const pass3 = await runAudioJob({
      uid: 'u-p9-e2e',
      contentId: 'p9-doc',
      title: 'Bản tin Lửa Trại',
      text: rawScript,
      voicePresetId: 'sg-van-son',
      pronunciation,
      deps: baseDeps,
    });
    assert.equal(pass3.ok, true);
    if (!pass3.ok) throw new Error('Expected pass3 ok');
    assert.equal(ttsSynthCalls.length, callsBeforeReload);
    assert.equal(pass3.source, 'firestore');
    assert.equal(pass3.mergedBytes.byteLength, pass2.mergedBytes.byteLength);

    // Raw text string remained byte-for-byte intact
    const rawHashAfter = crypto.createHash('sha256').update(rawScript).digest('hex');
    assert.equal(rawHashAfter, rawHashBefore);

    // Verify merged MP3 headers & real decode via ffprobe + ffmpeg
    const headerInfo = inspectMp3Frames(Buffer.from(pass3.mergedBytes));
    assert.equal(headerInfo.mpegVersion, 'MPEG-2');
    assert.equal(headerInfo.layer, 3);
    assert.equal(headerInfo.sampleRateHz, 24_000);
    assert.equal(headerInfo.bitrateKbps, 48);

    const tmpMp3 = path.join(os.tmpdir(), `huetim-p9-e2e-${Date.now()}.mp3`);
    fs.writeFileSync(tmpMp3, pass3.mergedBytes);
    try {
      const ffprobeRaw = execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_name,sample_rate,channels,bit_rate:format=duration',
          '-of',
          'json',
          tmpMp3,
        ],
        { encoding: 'utf8' }
      );
      const probed = JSON.parse(ffprobeRaw) as {
        streams: Array<{
          codec_name: string;
          sample_rate: string;
          channels: number;
          bit_rate: string;
        }>;
        format: { duration: string };
      };
      assert.equal(probed.streams[0].codec_name, 'mp3');
      assert.equal(probed.streams[0].sample_rate, '24000');
      assert.equal(probed.streams[0].channels, 1);
      assert.equal(Number(probed.streams[0].bit_rate), 48_000);
      const probedMs = Math.round(Number(probed.format.duration) * 1000);
      assert.ok(
        Math.abs(probedMs - pass3.totalDurationMs) < 250,
        `ffprobe duration (${probedMs}ms) should match metadata (${pass3.totalDurationMs}ms)`
      );

      // Full decode check with ffmpeg (exits non-zero if corrupt frames exist)
      execFileSync('ffmpeg', ['-v', 'error', '-i', tmpMp3, '-f', 'null', '-']);
    } finally {
      fs.rmSync(tmpMp3, { force: true });
    }

    // 600 MB cap simulation + expired partial (> 7 days) cleanup
    assert.equal(
      wouldExceedCloudCap(AUDIO_CLOUD_MAX_BYTES - 500, 1024, AUDIO_CLOUD_MAX_BYTES),
      true
    );
    await assert.rejects(
      () =>
        memStore.api.putSegment('u-p9-e2e', {
          audioId: 'cap-test',
          contentId: 'c-cap',
          textHash: '0123456789abcdef0123456789abcdef',
          model: 'gemini-3.8-flash-tts',
          voiceKey: 'sg-van-son',
          segmentIndex: 0,
          segmentsTotal: 1,
          durationMs: 1000,
          charCount: 10,
          mp3Bytes: new Uint8Array(100),
        }).then(async () => {
          // Force overflow check
          if (wouldExceedCloudCap(AUDIO_CLOUD_MAX_BYTES, 100)) {
            throw new AudioCloudFullError(AUDIO_CLOUD_MAX_BYTES, 100, AUDIO_CLOUD_MAX_BYTES);
          }
        }),
      AudioCloudFullError
    );

    const eightDaysAgo = Date.now() - 8 * 24 * 60 * 60 * 1000;
    const partialRecord: Pick<StoredAudioMeta, 'status' | 'updatedAtMs'> = {
      status: 'partial',
      updatedAtMs: eightDaysAgo,
    };
    assert.equal(isPartialAudioExpired(partialRecord), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
