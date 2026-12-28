import type { PronunciationEntry } from '../../shared/pronunciation.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import {
  fetchTtsSegmentBinary,
  planTtsAudio,
  type TtsPlanResponse,
  type TtsSegmentFetchResult,
  type TtsVoiceMode,
} from './api.ts';
import {
  deleteCachedAudio,
  getCachedAudio,
  putCachedAudio,
  type CachedAudioEntry,
} from './audioIdbCache.ts';
import {
  AudioCloudFullError,
  AudioStore,
  type StoredAudioMeta,
} from './audioStore.ts';
import { mergeMp3Segments, type PlayerSegmentItem } from './segmentedPlayer.ts';
import { recordTtsCallUsage } from './ttsUsageStore.ts';

export interface AudioJobProgress {
  phase:
    | 'planning'
    | 'loading_cache'
    | 'synthesizing'
    | 'completed'
    | 'error'
    | 'cancelled';
  currentSegment: number;
  totalSegments: number;
  completedSegments: number;
  model: string | null;
  keySlot: number | 'sys' | null;
  usedSystemFallback: boolean;
  cloudFullNotice: string | null;
  source: 'idb' | 'firestore' | 'tts' | null;
}

export interface AudioJobDeps {
  planFn?: typeof planTtsAudio;
  fetchSegmentFn?: typeof fetchTtsSegmentBinary;
  getCachedFn?: typeof getCachedAudio;
  putCachedFn?: typeof putCachedAudio;
  deleteCachedFn?: typeof deleteCachedAudio;
  recordUsageFn?: (keySlot: number | 'sys') => void;
  audioStore?: Pick<
    typeof AudioStore,
    'getMeta' | 'getSegment' | 'putSegment' | 'deleteAudio' | 'linkContentPodcastAudio'
  >;
}

export type AudioJobResult =
  | {
      ok: true;
      audioId: string;
      textHash: string;
      model: string;
      keySlot: number | 'sys' | null;
      usedSystemFallback: boolean;
      cloudFull: boolean;
      cloudFullNotice: string | null;
      totalSegments: number;
      totalDurationMs: number;
      mergedBytes: Uint8Array;
      source: 'idb' | 'firestore' | 'tts';
    }
  | {
      ok: false;
      code: string;
      error: string;
      audioId?: string;
      failedLockedModel?: string | null;
      canSwitchNextModel: boolean;
      canFallbackBrowserSpeech: boolean;
    };

export interface RunAudioJobOptions {
  uid: string;
  contentId: string;
  title: string;
  text: string;
  voicePresetId: string;
  voiceMode?: TtsVoiceMode;
  genreId?: string;
  voiceOverrides?: Record<string, string>;
  castOverrides?: Record<string, CastOverrideSetting>;
  pronunciation?: PronunciationEntry[];
  replaceOldAudioId?: string | null;
  audioTextAt?: string;
  excludeModels?: readonly string[];
  signal?: AbortSignal;
  onProgress?: (progress: AudioJobProgress) => void;
  onSegmentReady?: (segment: PlayerSegmentItem, totalSegments: number) => void;
  onFirstSegmentReadyToPlay?: () => void;
  deps?: AudioJobDeps;
}

export async function runAudioJob(
  options: RunAudioJobOptions
): Promise<AudioJobResult> {
  const planFn = options.deps?.planFn ?? planTtsAudio;
  const fetchSegmentFn = options.deps?.fetchSegmentFn ?? fetchTtsSegmentBinary;
  const getCachedFn = options.deps?.getCachedFn ?? getCachedAudio;
  const putCachedFn = options.deps?.putCachedFn ?? putCachedAudio;
  const deleteCachedFn = options.deps?.deleteCachedFn ?? deleteCachedAudio;
  const recordUsageFn =
    options.deps?.recordUsageFn ?? ((slot) => void recordTtsCallUsage(slot));
  const store = options.deps?.audioStore ?? AudioStore;

  const excluded = new Set(options.excludeModels ?? []);

  const emitProgress = (
    patch: Partial<AudioJobProgress> & Pick<AudioJobProgress, 'phase'>
  ) => {
    options.onProgress?.({
      currentSegment: 0,
      totalSegments: 0,
      completedSegments: 0,
      model: null,
      keySlot: null,
      usedSystemFallback: false,
      cloudFullNotice: null,
      source: null,
      ...patch,
    });
  };

  if (options.signal?.aborted) {
    emitProgress({ phase: 'cancelled' });
    return {
      ok: false,
      code: 'CANCELLED',
      error: 'Đã dừng tạo âm thanh.',
      canSwitchNextModel: false,
      canFallbackBrowserSpeech: false,
    };
  }

  emitProgress({ phase: 'planning' });
  let plan: TtsPlanResponse;
  try {
    plan = await planFn({
      contentId: options.contentId,
      voicePresetId: options.voicePresetId,
      voiceMode: options.voiceMode,
      genreId: options.genreId,
      voiceOverrides: options.voiceOverrides,
      castOverrides: options.castOverrides,
      text: options.text,
      pronunciation: options.pronunciation,
    });
  } catch (error) {
    const msg =
      error instanceof Error
        ? error.message
        : 'Không lập được kế hoạch phân đoạn âm thanh.';
    emitProgress({ phase: 'error' });
    return {
      ok: false,
      code: 'PLAN_ERROR',
      error: msg,
      canSwitchNextModel: false,
      canFallbackBrowserSpeech: false,
    };
  }

  const cleanupReplacedOldAudio = async () => {
    const oldId = options.replaceOldAudioId?.trim();
    if (!oldId || oldId === plan.audioId) {
      return;
    }
    await Promise.all([
      store.deleteAudio(options.uid, oldId).catch(() => {}),
      deleteCachedFn(oldId).catch(() => {}),
    ]);
  };

  // 1. Check local IndexedDB cache first
  const cached: CachedAudioEntry | null = await getCachedFn(plan.audioId);
  if (
    cached &&
    cached.mp3Bytes.byteLength > 0 &&
    !excluded.has(cached.model)
  ) {
    emitProgress({
      phase: 'loading_cache',
      totalSegments: 1,
      completedSegments: 1,
      currentSegment: 1,
      model: cached.model,
      source: 'idb',
    });
    options.onSegmentReady?.(
      {
        index: 0,
        mp3Bytes: cached.mp3Bytes,
        durationMs: cached.totalDurationMs,
      },
      1
    );
    options.onFirstSegmentReadyToPlay?.();
    await cleanupReplacedOldAudio();
    emitProgress({
      phase: 'completed',
      totalSegments: 1,
      completedSegments: 1,
      currentSegment: 1,
      model: cached.model,
      source: 'idb',
    });
    return {
      ok: true,
      audioId: plan.audioId,
      textHash: plan.textHash,
      model: cached.model,
      keySlot: null,
      usedSystemFallback: false,
      cloudFull: false,
      cloudFullNotice: null,
      totalSegments: 1,
      totalDurationMs: cached.totalDurationMs,
      mergedBytes: cached.mp3Bytes,
      source: 'idb',
    };
  }

  // 2. Check Firestore metadata for complete or partial resume
  let existingMeta: StoredAudioMeta | null = null;
  try {
    const meta = await store.getMeta(options.uid, plan.audioId);
    if (
      meta &&
      meta.textHash === plan.textHash &&
      meta.segmentsTotal === plan.segments &&
      !excluded.has(meta.model)
    ) {
      existingMeta = meta;
    }
  } catch {
    existingMeta = null;
  }

  const existingByIdx = new Map(
    (existingMeta?.segments ?? []).map((s) => [s.index, s])
  );

  let lockedModel: string | undefined =
    existingMeta?.model && !excluded.has(existingMeta.model)
      ? existingMeta.model
      : undefined;
  let lastKeySlot: number | 'sys' | null = null;
  let usedSystemFallback = false;
  let cloudFull = false;
  let cloudFullNotice: string | null = null;
  let anyCalledTts = false;

  const collectedChunks: Uint8Array[] = [];
  let totalDurationMs = 0;

  for (let i = 0; i < plan.segments; i += 1) {
    if (options.signal?.aborted) {
      emitProgress({
        phase: 'cancelled',
        currentSegment: i + 1,
        totalSegments: plan.segments,
        completedSegments: i,
        model: lockedModel ?? null,
        keySlot: lastKeySlot,
        usedSystemFallback,
        cloudFullNotice,
      });
      return {
        ok: false,
        code: 'CANCELLED',
        error: 'Đã dừng tạo âm thanh.',
        audioId: plan.audioId,
        canSwitchNextModel: false,
        canFallbackBrowserSpeech: false,
      };
    }

    const storedSeg = existingByIdx.get(i);
    if (storedSeg) {
      try {
        emitProgress({
          phase: 'loading_cache',
          currentSegment: i + 1,
          totalSegments: plan.segments,
          completedSegments: i,
          model: lockedModel ?? null,
          keySlot: lastKeySlot,
          usedSystemFallback,
          cloudFullNotice,
          source: 'firestore',
        });

        const bytes = await store.getSegment(
          options.uid,
          plan.audioId,
          i,
          storedSeg.partCount
        );
        collectedChunks.push(bytes);
        totalDurationMs += storedSeg.durationMs;
        options.onSegmentReady?.(
          {
            index: i,
            mp3Bytes: bytes,
            durationMs: storedSeg.durationMs,
          },
          plan.segments
        );
        if (i === 0) {
          options.onFirstSegmentReadyToPlay?.();
        }
        continue;
      } catch {
        // Missing/corrupt Firestore part -> fall through and synthesize this segment
      }
    }

    anyCalledTts = true;
    emitProgress({
      phase: 'synthesizing',
      currentSegment: i + 1,
      totalSegments: plan.segments,
      completedSegments: i,
      model: lockedModel ?? null,
      keySlot: lastKeySlot,
      usedSystemFallback,
      cloudFullNotice,
      source: 'tts',
    });

    let segRes: TtsSegmentFetchResult;
    try {
      segRes = await fetchSegmentFn(
        {
          contentId: options.contentId,
          voicePresetId: options.voicePresetId,
          voiceMode: options.voiceMode,
          genreId: options.genreId,
          voiceOverrides: options.voiceOverrides,
          castOverrides: options.castOverrides,
          segmentIndex: i,
          text: options.text,
          lockedModel,
          excludeModels: excluded.size > 0 ? Array.from(excluded) : undefined,
          pronunciation: options.pronunciation,
        },
        options.signal
      );
    } catch (error) {
      if (options.signal?.aborted) {
        emitProgress({ phase: 'cancelled' });
        return {
          ok: false,
          code: 'CANCELLED',
          error: 'Đã dừng tạo âm thanh.',
          audioId: plan.audioId,
          canSwitchNextModel: false,
          canFallbackBrowserSpeech: false,
        };
      }
      const msg =
        error instanceof Error ? error.message : 'Lỗi kết nối khi tạo âm thanh.';
      emitProgress({ phase: 'error' });
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        error: msg,
        audioId: plan.audioId,
        canSwitchNextModel: false,
        canFallbackBrowserSpeech: false,
      };
    }

    if (!segRes.ok) {
      emitProgress({
        phase: 'error',
        currentSegment: i + 1,
        totalSegments: plan.segments,
        completedSegments: i,
        model: segRes.model ?? lockedModel ?? null,
        keySlot: segRes.keySlot ?? lastKeySlot,
      });
      return {
        ok: false,
        code: segRes.code,
        error: segRes.error,
        audioId: plan.audioId,
        failedLockedModel: segRes.lockedModel ?? lockedModel ?? null,
        canSwitchNextModel: segRes.code === 'MODEL_LOCKED_EXHAUSTED',
        canFallbackBrowserSpeech: segRes.code === 'ALL_TTS_EXHAUSTED',
      };
    }

    if (!segRes.cacheHit) {
      recordUsageFn(segRes.keySlot);
    }

    if (!lockedModel) {
      lockedModel = segRes.model;
    }
    lastKeySlot = segRes.keySlot;
    if (segRes.usedSystemFallback) {
      usedSystemFallback = true;
    }

    if (!cloudFull) {
      try {
        await store.putSegment(options.uid, {
          audioId: plan.audioId,
          contentId: options.contentId,
          textHash: plan.textHash,
          model: lockedModel,
          voiceKey: plan.voicePresetId,
          segmentIndex: i,
          segmentsTotal: plan.segments,
          durationMs: segRes.durationMs,
          charCount: segRes.segmentChars || plan.segmentCharCounts[i] || 0,
          mp3Bytes: segRes.mp3Bytes,
        });
      } catch (err) {
        if (err instanceof AudioCloudFullError) {
          cloudFull = true;
          cloudFullNotice = err.message;
        }
      }
    }

    collectedChunks.push(segRes.mp3Bytes);
    totalDurationMs += segRes.durationMs;

    options.onSegmentReady?.(
      {
        index: i,
        mp3Bytes: segRes.mp3Bytes,
        durationMs: segRes.durationMs,
      },
      plan.segments
    );
    if (i === 0) {
      options.onFirstSegmentReadyToPlay?.();
    }
  }

  const mergedBytes = mergeMp3Segments(collectedChunks);
  const finalModel = lockedModel ?? existingMeta?.model ?? 'tts';

  await putCachedFn({
    audioId: plan.audioId,
    contentId: options.contentId,
    title: options.title,
    voicePresetId: plan.voicePresetId,
    model: finalModel,
    mp3Bytes: mergedBytes,
    totalDurationMs,
  }).catch(() => false);

  if (!cloudFull) {
    await store
      .linkContentPodcastAudio(options.uid, options.contentId, {
        voicePresetId: plan.voicePresetId,
        audioId: plan.audioId,
        audioTextAt: options.audioTextAt ?? new Date().toISOString(),
        lastVoicedAt: new Date().toISOString(),
      })
      .catch(() => {});
  }

  // Non-destructive replacement: only delete old audio after the new audio is completely done!
  await cleanupReplacedOldAudio();

  const finalSource = anyCalledTts ? 'tts' : 'firestore';
  emitProgress({
    phase: 'completed',
    currentSegment: plan.segments,
    totalSegments: plan.segments,
    completedSegments: plan.segments,
    model: finalModel,
    keySlot: lastKeySlot,
    usedSystemFallback,
    cloudFullNotice,
    source: finalSource,
  });

  return {
    ok: true,
    audioId: plan.audioId,
    textHash: plan.textHash,
    model: finalModel,
    keySlot: lastKeySlot,
    usedSystemFallback,
    cloudFull,
    cloudFullNotice,
    totalSegments: plan.segments,
    totalDurationMs,
    mergedBytes,
    source: finalSource,
  };
}
