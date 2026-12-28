import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  AUDIO_CLOUD_MAX_BYTES,
  AUDIO_PART_BYTES,
  BASE_SPEED,
  JINGLE_ON_EACH_TRACK,
} from '../config/app.ts';
import { planLruEvictions } from './audioIdbCache.ts';
import { runAudioJob } from './audioJob.ts';
import {
  AudioCloudFullError,
  computeUsageByteDelta,
  isPartialAudioExpired,
  joinByteParts,
  splitMp3IntoParts,
  wouldExceedCloudCap,
  type StoredAudioMeta,
} from './audioStore.ts';
import {
  encodeFloat32ToWavBytes,
  generateJingleSamples,
} from './jingle.ts';
import {
  buildSafeMp3Filename,
  computeCumulativeProgress,
  locateSeekPosition,
  mergeMp3Segments,
} from './segmentedPlayer.ts';
import {
  getPacificDateKey,
  loadTtsUsageForToday,
  recordTtsCallUsage,
  type StorageLike,
} from './ttsUsageStore.ts';

function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

function makeMockPlan(
  audioId: string,
  textHash: string,
  segments = 1,
  segmentCharCounts = [20]
) {
  return {
    ok: true as const,
    audioId,
    textHash,
    voicePresetId: 'sg-am-ap-ke-chuyen',
    voiceName: 'Kore',
    styleVersion: 'p7-v1',
    rhythmId: 'nhanh-gon',
    rhythmLabel: 'Nhanh gọn',
    pronunciationHash: 'none',
    spokenPreview: 'Văn bản thử nghiệm.',
    segments,
    segmentCharCounts,
    totalSpokenChars: segmentCharCounts.reduce((a, b) => a + b, 0),
    estimatedTotalBytes: 9300 * segments,
    estimatedDurationMs: 1540 * segments,
  };
}

test('splitMp3IntoParts chunks <= 700,000 bytes and joinByteParts restores exact SHA-256', () => {
  const raw = new Uint8Array(1_550_123);
  for (let i = 0; i < raw.length; i += 1) {
    raw[i] = (i * 31) & 0xff;
  }
  const parts = splitMp3IntoParts(raw, AUDIO_PART_BYTES);
  assert.equal(parts.length, 3);
  for (const p of parts) {
    assert.ok(p.length > 0 && p.length <= AUDIO_PART_BYTES);
  }
  const joined = joinByteParts(parts);
  assert.equal(joined.length, raw.length);
  assert.equal(sha256Hex(joined), sha256Hex(raw));
});

test('usage byte delta, 600MB cap check, and 7-day partial expiry check', () => {
  const deltaNew = computeUsageByteDelta([], 0, 120_000);
  assert.equal(deltaNew, 120_000);

  const deltaOverwrite = computeUsageByteDelta(
    [{ index: 0, bytes: 120_000, durationMs: 20_000, partCount: 1, charCount: 400 }],
    0,
    135_000
  );
  assert.equal(deltaOverwrite, 15_000);

  assert.equal(wouldExceedCloudCap(AUDIO_CLOUD_MAX_BYTES - 10_000, 10_000), false);
  assert.equal(wouldExceedCloudCap(AUDIO_CLOUD_MAX_BYTES - 10_000, 10_001), true);

  const now = Date.now();
  assert.equal(
    isPartialAudioExpired(
      { status: 'partial', updatedAtMs: now - 8 * 24 * 60 * 60 * 1000 },
      now
    ),
    true
  );
  assert.equal(
    isPartialAudioExpired(
      { status: 'complete', updatedAtMs: now - 30 * 24 * 60 * 60 * 1000 },
      now
    ),
    false
  );
});

test('planLruEvictions evicts oldest accessed tracks to keep cache <= 200MB', () => {
  const MB = 1024 * 1024;
  const evict = planLruEvictions(
    [
      { audioId: 'old', sizeBytes: 80 * MB, lastAccessedAt: 100 },
      { audioId: 'mid', sizeBytes: 80 * MB, lastAccessedAt: 200 },
      { audioId: 'new', sizeBytes: 30 * MB, lastAccessedAt: 300 },
    ],
    50 * MB,
    200 * MB
  );
  assert.deepEqual(evict, ['old']);
});

test('BASE_SPEED, JINGLE_ON_EACH_TRACK, and synthesized Scout jingle WAV output meet P7 specs', () => {
  assert.equal(BASE_SPEED, 1.05);
  assert.equal(JINGLE_ON_EACH_TRACK, true);

  const sampleRate = 24_000;
  const durationMs = 1450;
  const samples = generateJingleSamples(sampleRate, durationMs / 1000);
  assert.ok(durationMs >= 1200 && durationMs <= 1800);
  assert.equal(samples.length, Math.round((sampleRate * durationMs) / 1000));

  // Attack starts near zero, body has real energy, tail fades near zero
  assert.ok(Math.abs(samples[0]) < 0.001);
  assert.ok(Math.abs(samples[samples.length - 1]) < 0.01);
  let maxPeak = 0;
  for (let i = 0; i < samples.length; i += 100) {
    maxPeak = Math.max(maxPeak, Math.abs(samples[i]));
  }
  assert.ok(maxPeak > 0.05 && maxPeak <= 0.35);

  const wavBytes = encodeFloat32ToWavBytes(samples, sampleRate);
  assert.equal(String.fromCharCode(...wavBytes.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wavBytes.slice(8, 12)), 'WAVE');
  assert.equal(wavBytes.byteLength, 44 + samples.length * 2);
});

test('segmentedPlayer progress, seek, merge, and safe filename helpers (jingle never merged into MP3 download)', () => {
  const durations = [10_000, 20_000, 15_000];
  assert.deepEqual(computeCumulativeProgress(durations, 1, 5_000), {
    currentTimeMs: 15_000,
    totalDurationMs: 45_000,
  });
  assert.deepEqual(locateSeekPosition(durations, 32_500), {
    segmentIndex: 2,
    offsetMs: 2_500,
  });
  const merged = mergeMp3Segments([
    new Uint8Array([1, 2]),
    new Uint8Array([3, 4, 5]),
  ]);
  assert.deepEqual(Array.from(merged), [1, 2, 3, 4, 5]);
  assert.equal(
    buildSafeMp3Filename('Lửa trại Liên đoàn Non Nước!'),
    'lua-trai-lien-doan-non-nuoc.mp3'
  );
});

test('ttsUsageStore tracks per-key counts by America/Los_Angeles date', () => {
  const storage = makeMemoryStorage();
  const sampleDate = new Date('2026-06-15T18:00:00Z');
  const ptDay = getPacificDateKey(sampleDate);
  assert.equal(ptDay, '2026-06-15');

  recordTtsCallUsage(1, sampleDate, storage);
  recordTtsCallUsage(1, sampleDate, storage);
  recordTtsCallUsage('sys', sampleDate, storage);

  const loaded = loadTtsUsageForToday(sampleDate, storage);
  assert.equal(loaded.counts.slot_1, 2);
  assert.equal(loaded.counts.sys, 1);
});

test('runAudioJob resumes from partial Firestore meta without re-calling TTS for completed segments', async () => {
  const seg0Bytes = new Uint8Array([10, 20, 30]);
  const seg1Bytes = new Uint8Array([40, 50, 60]);
  const fetchedSegments: number[] = [];
  const recordedSlots: Array<number | 'sys'> = [];

  const partialMeta: StoredAudioMeta = {
    audioId: 'a1b2c3d4e5f6a1b2c3d4',
    contentId: 'cnt_1',
    textHash: 'hash_abc1234567890123',
    model: 'gemini-3.8-flash-tts',
    voiceKey: 'sg-am-ap-ke-chuyen',
    format: 'mp3',
    sampleRate: 24_000,
    kbps: 48,
    segments: [
      { index: 0, bytes: 3, durationMs: 4000, partCount: 1, charCount: 100 },
    ],
    segmentsTotal: 2,
    totalBytes: 3,
    totalDurationMs: 4000,
    status: 'partial',
    updatedAtMs: Date.now(),
  };

  let cachedWritten = false;
  let linkedPodcast = false;

  const res = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_1',
    title: 'Bài thử',
    text: 'Văn bản thử nghiệm.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    deps: {
      planFn: async () =>
        makeMockPlan(partialMeta.audioId, partialMeta.textHash, 2, [100, 120]),
      getCachedFn: async () => null,
      putCachedFn: async () => {
        cachedWritten = true;
        return true;
      },
      recordUsageFn: (slot) => recordedSlots.push(slot),
      audioStore: {
        getMeta: async () => partialMeta,
        getSegment: async (_uid, _id, segIdx) => {
          assert.equal(segIdx, 0);
          return seg0Bytes;
        },
        putSegment: async () => ({ ...partialMeta, status: 'complete' }),
        deleteAudio: async () => {},
        linkContentPodcastAudio: async () => {
          linkedPodcast = true;
        },
      },
      fetchSegmentFn: async (payload) => {
        fetchedSegments.push(payload.segmentIndex);
        assert.equal(payload.lockedModel, 'gemini-3.8-flash-tts');
        return {
          ok: true,
          audioId: partialMeta.audioId,
          textHash: partialMeta.textHash,
          segmentIndex: payload.segmentIndex,
          segmentsTotal: 2,
          segmentChars: 120,
          model: 'gemini-3.8-flash-tts',
          keySlot: 2,
          durationMs: 5000,
          usedSystemFallback: false,
          cacheHit: false,
          mp3Bytes: seg1Bytes,
        };
      },
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(fetchedSegments, [1]);
    assert.deepEqual(recordedSlots, [2]);
    assert.deepEqual(Array.from(res.mergedBytes), [10, 20, 30, 40, 50, 60]);
    assert.equal(res.totalDurationMs, 9000);
    assert.equal(cachedWritten, true);
    assert.equal(linkedPodcast, true);
  }
});

test('runAudioJob deletes replaceOldAudioId ONLY after new synthesis succeeds (never when new fails)', async () => {
  const deletedIds: string[] = [];
  const recordDeleted = (id: string) => {
    deletedIds.push(id);
  };
  let fetchCalled = 0;

  // Case 1: New synthesis fails -> old audio MUST NOT be deleted
  const failed = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_regen',
    title: 'Bài viết',
    text: 'Nội dung mới.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    replaceOldAudioId: 'old_audio_keep_safe',
    deps: {
      planFn: async () =>
        makeMockPlan('new_audio_id_11111111', 'hash_new_123456789012', 1, [25]),
      getCachedFn: async () => null,
      audioStore: {
        getMeta: async () => null,
        getSegment: async () => new Uint8Array(),
        putSegment: async () => {
          throw new Error('should not write');
        },
        deleteAudio: async (_uid: string, id: string) => {
          recordDeleted(id);
        },
        linkContentPodcastAudio: async () => {},
      },
      fetchSegmentFn: async () => {
        fetchCalled += 1;
        return {
          ok: false,
          code: 'ALL_TTS_EXHAUSTED',
          error: 'Hết hạn mức.',
          retryable: true,
        };
      },
    },
  });
  assert.equal(failed.ok, false);
  assert.equal(fetchCalled, 1);
  assert.deepEqual(deletedIds, []);

  // Case 2: IDB cache hit for the new version -> source is idb, 0 TTS calls, and old audio IS deleted
  const succeededFromIdb = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_regen',
    title: 'Bài viết',
    text: 'Nội dung mới.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    replaceOldAudioId: 'old_audio_keep_safe',
    deps: {
      planFn: async () =>
        makeMockPlan('new_audio_id_11111111', 'hash_new_123456789012', 1, [25]),
      getCachedFn: async () => ({
        audioId: 'new_audio_id_11111111',
        textHash: 'hash_new_123456789012',
        contentId: 'cnt_regen',
        title: 'Bài viết',
        voicePresetId: 'sg-am-ap-ke-chuyen',
        voiceKey: 'sg-am-ap-ke-chuyen',
        model: 'gemini-3.8-flash-tts',
        mp3Bytes: new Uint8Array([7, 8, 9]),
        totalDurationMs: 2000,
        sizeBytes: 3,
        lastAccessedAt: Date.now(),
      }),
      audioStore: {
        getMeta: async () => null,
        getSegment: async () => new Uint8Array(),
        putSegment: async () => {
          throw new Error('should not write');
        },
        deleteAudio: async (_uid: string, id: string) => {
          recordDeleted(id);
        },
        linkContentPodcastAudio: async () => {},
      },
      fetchSegmentFn: async () => {
        throw new Error('IDB cache hit must make 0 TTS calls');
      },
    },
  });
  assert.equal(succeededFromIdb.ok, true);
  if (succeededFromIdb.ok) {
    assert.equal(succeededFromIdb.source, 'idb');
    assert.deepEqual(deletedIds, ['old_audio_keep_safe']);
  }
});

test('runAudioJob still returns playable MP3 when cloud 600MB cap throws AudioCloudFullError', async () => {
  const segBytes = new Uint8Array([99, 100, 101]);
  const res = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_2',
    title: 'Bài đầy kho',
    text: 'Nội dung.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    deps: {
      planFn: async () =>
        makeMockPlan('a1b2c3d4e5f6a1b2c3d5', 'hash_xyz1234567890123'),
      getCachedFn: async () => null,
      putCachedFn: async () => true,
      recordUsageFn: () => {},
      audioStore: {
        getMeta: async () => null,
        getSegment: async () => new Uint8Array(),
        putSegment: async () => {
          throw new AudioCloudFullError(
            AUDIO_CLOUD_MAX_BYTES,
            1024,
            AUDIO_CLOUD_MAX_BYTES
          );
        },
        deleteAudio: async () => {},
        linkContentPodcastAudio: async () => {},
      },
      fetchSegmentFn: async () => ({
        ok: true,
        audioId: 'a1b2c3d4e5f6a1b2c3d5',
        textHash: 'hash_xyz1234567890123',
        segmentIndex: 0,
        segmentsTotal: 1,
        segmentChars: 20,
        model: 'gemini-3.8-flash-tts',
        keySlot: 1,
        durationMs: 2500,
        usedSystemFallback: false,
        cacheHit: false,
        mp3Bytes: segBytes,
      }),
    },
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.cloudFull, true);
    assert.ok(res.cloudFullNotice?.includes('600 MB'));
    assert.deepEqual(Array.from(res.mergedBytes), [99, 100, 101]);
  }
});

test('runAudioJob surfaces model switch and browser fallback flags on TTS exhaustion errors', async () => {
  const lockedErr = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_3',
    title: 'Hết model khóa',
    text: 'Nội dung.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    deps: {
      planFn: async () =>
        makeMockPlan('a1b2c3d4e5f6a1b2c3d6', 'hash_err1234567890123'),
      getCachedFn: async () => null,
      audioStore: {
        getMeta: async () => null,
        getSegment: async () => new Uint8Array(),
        putSegment: async () => {
          throw new Error('should not write');
        },
        deleteAudio: async () => {},
        linkContentPodcastAudio: async () => {},
      },
      fetchSegmentFn: async () => ({
        ok: false,
        code: 'MODEL_LOCKED_EXHAUSTED',
        error: 'Hết hạn mức model khóa.',
        retryable: true,
        lockedModel: 'gemini-3.8-flash-tts',
      }),
    },
  });

  assert.equal(lockedErr.ok, false);
  if (!lockedErr.ok) {
    assert.equal(lockedErr.canSwitchNextModel, true);
    assert.equal(lockedErr.failedLockedModel, 'gemini-3.8-flash-tts');
  }

  const allErr = await runAudioJob({
    uid: 'uid_1',
    contentId: 'cnt_4',
    title: 'Hết toàn bộ TTS',
    text: 'Nội dung.',
    voicePresetId: 'sg-am-ap-ke-chuyen',
    deps: {
      planFn: async () =>
        makeMockPlan('a1b2c3d4e5f6a1b2c3d7', 'hash_all1234567890123'),
      getCachedFn: async () => null,
      audioStore: {
        getMeta: async () => null,
        getSegment: async () => new Uint8Array(),
        putSegment: async () => {
          throw new Error('should not write');
        },
        deleteAudio: async () => {},
        linkContentPodcastAudio: async () => {},
      },
      fetchSegmentFn: async () => ({
        ok: false,
        code: 'ALL_TTS_EXHAUSTED',
        error: 'Mọi model TTS đều hết hạn mức.',
        retryable: true,
      }),
    },
  });

  assert.equal(allErr.ok, false);
  if (!allErr.ok) {
    assert.equal(allErr.canFallbackBrowserSpeech, true);
  }
});
