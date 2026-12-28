import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import {
  computePronunciationHash,
  normalizePronunciationEntries,
  type PronunciationEntry,
} from '../../shared/pronunciation.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import { MAX_TOTAL_MS, TTS_PAUSE_TAGS } from '../config/ai.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  parseGeminiKeys,
  type GeminiKeyRequest,
} from '../middleware/geminiKeys.ts';
import { resolveRhythmForGenre } from '../services/tts/rhythm.ts';
import {
  computeAudioId,
  planDialogueAudioSegments,
} from '../services/tts/textPrep.ts';
import {
  synthesizeTtsSegmentWithResilience,
  type TtsGenerateFn,
  type TtsSynthesisResult,
} from '../services/tts/ttsService.ts';
import {
  DEFAULT_VOICE_PRESET_ID,
  isValidPrebuiltVoice,
  PREBUILT_TTS_VOICES,
  resolveVoiceDeliveryMode,
  resolveVoicePreset,
  SAMPLE_VOICE_TEST_TEXT,
  TTS_VOICE_PRESETS,
  type VoiceDeliveryMode,
} from '../services/tts/voices.ts';
import {
  defaultResilienceState,
  type KeySlot,
  type ResilienceState,
} from '../utils/resilience.ts';

export interface CachedTtsSegment {
  audioId: string;
  textHash: string;
  segmentIndex: number;
  segmentsTotal: number;
  segmentChars: number;
  mp3Buffer: Buffer;
  durationMs: number;
  model: string;
  keySlot: KeySlot;
  usedSystemFallback: boolean;
  createdAtMs: number;
}

export interface TtsRouterDeps {
  authMiddleware?: RequestHandler;
  resilienceState?: ResilienceState;
  getSystemKey?: () => string;
  ttsGenerateFn?: TtsGenerateFn;
  maxCachedSegments?: number;
  segmentTimeoutMs?: number;
}

const CONTENT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_TEXT_CHARS = 60_000;
const MAX_SAMPLE_CHARS = 300;
const DEFAULT_MAX_CACHED_SEGMENTS = 30;
// Rough estimate for MP3 CBR 48 kbps (~6000 bytes/s, ~13 Vietnamese chars/s -> ~462 bytes/char)
const ESTIMATED_BYTES_PER_CHAR = 465;
const ESTIMATED_MS_PER_CHAR = 77;

function parseVoiceOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim().slice(0, 64);
    if (cleanKey && isValidPrebuiltVoice(val)) {
      out[cleanKey] = val.trim();
    }
  }
  return out;
}

function parseCastOverrides(
  raw: unknown
): Record<string, CastOverrideSetting> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, CastOverrideSetting> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 30);
  for (const [speakerKey, val] of entries) {
    const cleanSpeaker = normalizeNfc(speakerKey).trim().slice(0, 64);
    if (!cleanSpeaker || !val || typeof val !== 'object' || Array.isArray(val)) {
      continue;
    }
    const rec = val as Record<string, unknown>;
    const presetRaw =
      typeof rec.voicePresetId === 'string' ? rec.voicePresetId.trim() : '';
    const resolved = resolveVoicePreset(presetRaw);
    if (!presetRaw || resolved.id !== presetRaw) {
      continue;
    }
    const mode: VoiceDeliveryMode =
      rec.voiceMode === 'alternate' ? 'alternate' : 'default';
    out[cleanSpeaker] = {
      voicePresetId: resolved.id,
      voiceMode: mode,
    };
  }
  return out;
}

function validatePlanInput(body: unknown):
  | {
      ok: true;
      data: {
        contentId: string;
        voicePresetId: string;
        voiceMode: VoiceDeliveryMode;
        genreId?: string;
        voiceOverrides: Record<string, string>;
        castOverrides: Record<string, CastOverrideSetting>;
        text: string;
        pronunciation: PronunciationEntry[];
      };
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' };
  }
  const rec = body as Record<string, unknown>;
  const contentId = typeof rec.contentId === 'string' ? rec.contentId.trim() : '';
  if (!CONTENT_ID_RE.test(contentId)) {
    return { ok: false, error: 'Mã nội dung (contentId) không hợp lệ.' };
  }

  const text = typeof rec.text === 'string' ? normalizeNfc(rec.text) : '';
  if (!text.trim()) {
    return { ok: false, error: 'Vui lòng có nội dung văn bản trước khi chuyển giọng đọc.' };
  }
  if (text.length > MAX_TEXT_CHARS) {
    return {
      ok: false,
      error: `Nội dung vượt quá giới hạn ${MAX_TEXT_CHARS.toLocaleString('vi-VN')} ký tự.`,
    };
  }

  const voicePresetId =
    typeof rec.voicePresetId === 'string' && rec.voicePresetId.trim()
      ? rec.voicePresetId.trim()
      : DEFAULT_VOICE_PRESET_ID;

  const voiceMode: VoiceDeliveryMode =
    rec.voiceMode === 'alternate' ? 'alternate' : 'default';

  const genreId =
    typeof rec.genreId === 'string' && rec.genreId.trim()
      ? rec.genreId.trim().slice(0, 64)
      : undefined;

  return {
    ok: true,
    data: {
      contentId,
      voicePresetId,
      voiceMode,
      genreId,
      voiceOverrides: parseVoiceOverrides(rec.voiceOverrides),
      castOverrides: parseCastOverrides(rec.castOverrides),
      text,
      pronunciation: normalizePronunciationEntries(rec.pronunciation),
    },
  };
}

export function createTtsRouter(deps: TtsRouterDeps = {}): Router {
  const router = Router();
  const authMw = deps.authMiddleware ?? requireAuth;
  const resilienceState = deps.resilienceState ?? defaultResilienceState;
  const getSystemKey =
    deps.getSystemKey ?? (() => process.env.GEMINI_API_KEY?.trim() ?? '');
  const maxCachedSegments =
    deps.maxCachedSegments ?? DEFAULT_MAX_CACHED_SEGMENTS;
  const segmentTimeoutMs = deps.segmentTimeoutMs ?? MAX_TOTAL_MS + 30_000;

  // Bounded RAM segment cache + in-flight deduplication (never writes disk)
  const segmentCache = new Map<string, CachedTtsSegment>();
  const inFlightSegments = new Map<string, Promise<TtsSynthesisResult>>();
  const activeUsers = new Set<string>();

  const setCachedSegment = (key: string, entry: CachedTtsSegment) => {
    if (segmentCache.has(key)) {
      segmentCache.delete(key);
    } else if (segmentCache.size >= maxCachedSegments) {
      const oldestKey = segmentCache.keys().next().value;
      if (oldestKey !== undefined) {
        segmentCache.delete(oldestKey);
      }
    }
    segmentCache.set(key, entry);
  };

  const sendCachedSegment = (
    res: GeminiKeyRequest['res'],
    entry: CachedTtsSegment,
    cacheHit: boolean
  ) => {
    if (!res || res.writableEnded || res.destroyed) {
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Audio-Id', entry.audioId);
    res.setHeader('X-Text-Hash', entry.textHash);
    res.setHeader('X-Segment', String(entry.segmentIndex));
    res.setHeader('X-Segments-Total', String(entry.segmentsTotal));
    res.setHeader('X-Segment-Chars', String(entry.segmentChars));
    res.setHeader('X-Model', entry.model);
    res.setHeader('X-Key-Slot', String(entry.keySlot));
    res.setHeader('X-Duration-Ms', String(entry.durationMs));
    res.setHeader(
      'X-Used-System-Fallback',
      entry.usedSystemFallback ? '1' : '0'
    );
    res.setHeader('X-Cache-Hit', cacheHit ? '1' : '0');
    res.send(entry.mp3Buffer);
  };

  router.get('/voices', authMw, (_req, res) => {
    res.json({
      defaultVoicePresetId: DEFAULT_VOICE_PRESET_ID,
      prebuiltVoices: PREBUILT_TTS_VOICES,
      sampleText: SAMPLE_VOICE_TEST_TEXT,
      voices: TTS_VOICE_PRESETS.map((v) => ({
        id: v.id,
        label: v.label,
        description: v.description,
        region: v.region,
        prebuiltVoice: v.prebuiltVoice,
        voiceName: v.prebuiltVoice,
        suggestedVoices: v.suggestedVoices,
        pitchTimbre: v.pitchTimbre,
        cadenceControlVi: v.cadenceControlVi,
        inlineTagGuideVi: v.inlineTagGuideVi,
        allowExpressiveTags: v.allowExpressiveTags,
        evidenceNoteVi: v.evidenceNoteVi,
        voiceDesignPrompt: v.voiceDesignPrompt,
        deliveryStylePrompt: v.deliveryStylePrompt,
        defaultModeLabel: v.defaultModeLabel ?? null,
        alternateDeliveryStyle: v.alternateDeliveryStyle ?? null,
        verificationLabel: v.verificationLabel,
        styleVersion: v.styleVersion,
      })),
    });
  });

  router.post('/plan', authMw, (req: GeminiKeyRequest, res) => {
    const validated = validatePlanInput(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const {
      contentId,
      voicePresetId,
      voiceMode: requestedMode,
      genreId,
      voiceOverrides,
      castOverrides,
      text,
      pronunciation,
    } = validated.data;
    const voice = resolveVoicePreset(voicePresetId, voiceOverrides);
    const voiceMode = resolveVoiceDeliveryMode(voice, requestedMode);
    const rhythm = resolveRhythmForGenre(genreId);
    const planned = planDialogueAudioSegments({
      rawText: text,
      defaultVoicePresetId: voice.id,
      defaultVoiceMode: voiceMode,
      voiceOverrides,
      castOverrides,
      pronunciation,
      rhythmId: rhythm.id,
      pauseTags: TTS_PAUSE_TAGS,
    });
    if (planned.segments.length === 0) {
      res.status(400).json({
        error: 'Không có nội dung đọc hợp lệ sau khi loại bỏ định dạng Markdown.',
      });
      return;
    }

    const audioId = computeAudioId(contentId, planned.textHash);
    const segmentCharCounts = planned.segments.map((s) => s.text.length);
    const totalSpokenChars = planned.spokenPreview.length;

    res.json({
      ok: true,
      audioId,
      textHash: planned.textHash,
      voicePresetId: voice.id,
      voiceMode,
      voiceName: voice.voiceName,
      styleVersion: voice.styleVersion,
      rhythmId: rhythm.id,
      rhythmLabel: rhythm.label,
      pronunciationHash: computePronunciationHash(pronunciation),
      spokenPreview: planned.spokenPreview,
      dialogueAnalysis: {
        isMultiSpeaker: planned.dialogue.isMultiSpeaker,
        cast: planned.dialogue.cast,
        turnsCount: planned.dialogue.turns.length,
        unrecognizedNotes: planned.dialogue.unrecognizedNotes,
      },
      segmentSpeakers: planned.segments.map((s) => ({
        speaker: s.speaker,
        voicePresetId: s.voicePresetId,
        voiceMode: s.voiceMode,
        voiceName: s.voiceName,
        charCount: s.text.length,
      })),
      segments: planned.segments.length,
      segmentCharCounts,
      totalSpokenChars,
      estimatedTotalBytes: Math.round(
        totalSpokenChars * ESTIMATED_BYTES_PER_CHAR
      ),
      estimatedDurationMs: Math.round(
        totalSpokenChars * ESTIMATED_MS_PER_CHAR
      ),
    });
  });

  router.post(
    '/voice-sample',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      const rec =
        req.body && typeof req.body === 'object'
          ? (req.body as Record<string, unknown>)
          : {};
      const voicePresetId =
        typeof rec.voicePresetId === 'string' && rec.voicePresetId.trim()
          ? rec.voicePresetId.trim()
          : DEFAULT_VOICE_PRESET_ID;
      const voiceOverrides = parseVoiceOverrides(rec.voiceOverrides);
      const customSample =
        typeof rec.spokenText === 'string'
          ? normalizeNfc(rec.spokenText).trim()
          : '';

      if (customSample.length > MAX_SAMPLE_CHARS) {
        res.status(400).json({
          error: `Câu nghe thử vượt quá ${MAX_SAMPLE_CHARS} ký tự.`,
        });
        return;
      }

      const sampleText = customSample || SAMPLE_VOICE_TEST_TEXT;
      const voice = resolveVoicePreset(voicePresetId, voiceOverrides);
      const voiceMode = resolveVoiceDeliveryMode(voice, rec.voiceMode);
      const sampleHash = crypto
        .createHash('sha256')
        .update(
          `${voice.id}:${voice.voiceName}:${voice.styleVersion}:${voiceMode}:${sampleText}`,
          'utf8'
        )
        .digest('hex')
        .slice(0, 24);
      const cacheKey = `${uid}:sample:${sampleHash}`;

      const cached = segmentCache.get(cacheKey);
      if (cached) {
        setCachedSegment(cacheKey, cached);
        sendCachedSegment(res, cached, true);
        return;
      }

      if (activeUsers.has(uid)) {
        res.status(429).json({
          ok: false,
          code: 'TTS_BUSY',
          error: 'Đang tạo một đoạn âm thanh khác, vui lòng chờ hoàn tất.',
          retryable: true,
        });
        return;
      }

      activeUsers.add(uid);
      const personalKeys = req.geminiKeys?.personalKeys ?? [];
      const allowSystemFallback = req.geminiKeys?.allowSystemFallback ?? true;
      const systemKey = getSystemKey();

      const serverAbort = new AbortController();
      const timeoutHandle = setTimeout(() => {
        serverAbort.abort();
      }, segmentTimeoutMs);

      try {
        const result = await synthesizeTtsSegmentWithResilience({
          text: sampleText,
          voicePresetId: voice.id,
          voiceMode,
          voiceOverrides,
          personalKeys,
          allowSystemFallback,
          systemKey,
          signal: serverAbort.signal,
          state: resilienceState,
          ttsGenerateFn: deps.ttsGenerateFn,
        });

        if (!result.ok) {
          if (res.writableEnded || res.destroyed) {
            return;
          }
          const status =
            result.code === 'NO_KEYS' ||
            result.code === 'INVALID_MODEL' ||
            result.code === 'REQUEST_ERROR'
              ? 400
              : 429;
          res.status(status).json({
            ok: false,
            code: result.code,
            error: result.message,
            retryable: result.retryable,
            keySlot: result.keySlot ?? null,
            model: result.model ?? null,
          });
          return;
        }

        const cachedEntry: CachedTtsSegment = {
          audioId: `sample_${sampleHash}`,
          textHash: sampleHash,
          segmentIndex: 0,
          segmentsTotal: 1,
          segmentChars: sampleText.length,
          mp3Buffer: result.mp3Buffer,
          durationMs: result.durationMs,
          model: result.model,
          keySlot: result.keySlot,
          usedSystemFallback: result.usedSystemFallback,
          createdAtMs: Date.now(),
        };
        setCachedSegment(cacheKey, cachedEntry);

        if (!res.writableEnded && !res.destroyed) {
          sendCachedSegment(res, cachedEntry, false);
        }
      } finally {
        clearTimeout(timeoutHandle);
        activeUsers.delete(uid);
      }
    }
  );

  router.post(
    '/segment',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      const validated = validatePlanInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const rec = req.body as Record<string, unknown>;
      const segmentIndex =
        typeof rec.segmentIndex === 'number' &&
        Number.isInteger(rec.segmentIndex)
          ? rec.segmentIndex
          : -1;
      const lockedModel =
        typeof rec.lockedModel === 'string' && rec.lockedModel.trim()
          ? rec.lockedModel.trim()
          : undefined;
      const excludeModels = Array.isArray(rec.excludeModels)
        ? rec.excludeModels
            .filter((item): item is string => typeof item === 'string')
            .map((m) => m.trim())
            .filter(Boolean)
            .slice(0, 5)
        : [];

      const {
        contentId,
        voicePresetId,
        voiceMode: requestedMode,
        genreId,
        voiceOverrides,
        castOverrides,
        text,
        pronunciation,
      } = validated.data;
      const voice = resolveVoicePreset(voicePresetId, voiceOverrides);
      const voiceMode = resolveVoiceDeliveryMode(voice, requestedMode);
      const rhythm = resolveRhythmForGenre(genreId);
      const planned = planDialogueAudioSegments({
        rawText: text,
        defaultVoicePresetId: voice.id,
        defaultVoiceMode: voiceMode,
        voiceOverrides,
        castOverrides,
        pronunciation,
        rhythmId: rhythm.id,
        pauseTags: TTS_PAUSE_TAGS,
      });

      if (planned.segments.length === 0) {
        res.status(400).json({
          error: 'Không có nội dung đọc hợp lệ sau khi chuẩn hóa.',
        });
        return;
      }
      if (segmentIndex < 0 || segmentIndex >= planned.segments.length) {
        res.status(400).json({
          error: `Chỉ số đoạn không hợp lệ (cần từ 0 đến ${planned.segments.length - 1}).`,
        });
        return;
      }

      const targetSeg = planned.segments[segmentIndex];
      const textHash = planned.textHash;
      const audioId = computeAudioId(contentId, textHash);
      const cacheKey = `${uid}:${audioId}:${segmentIndex}`;
      const excludedSet = new Set(excludeModels);

      const cached = segmentCache.get(cacheKey);
      if (
        cached &&
        (!lockedModel || cached.model === lockedModel) &&
        !excludedSet.has(cached.model)
      ) {
        setCachedSegment(cacheKey, cached);
        sendCachedSegment(res, cached, true);
        return;
      }

      const flightKey = `${cacheKey}:${lockedModel ?? ''}:${excludeModels.join(',')}`;
      const existingFlight = inFlightSegments.get(flightKey);
      if (existingFlight) {
        const result = await existingFlight;
        if (res.writableEnded || res.destroyed) {
          return;
        }
        if (!result.ok) {
          const status =
            result.code === 'NO_KEYS' ||
            result.code === 'INVALID_MODEL' ||
            result.code === 'REQUEST_ERROR'
              ? 400
              : 429;
          res.status(status).json({
            ok: false,
            code: result.code,
            error: result.message,
            retryable: result.retryable,
            lockedModel: result.lockedModel ?? null,
            keySlot: result.keySlot ?? null,
            model: result.model ?? null,
          });
          return;
        }
        const refreshed = segmentCache.get(cacheKey);
        if (refreshed) {
          sendCachedSegment(res, refreshed, true);
          return;
        }
      }

      if (activeUsers.has(uid)) {
        res.status(429).json({
          ok: false,
          code: 'TTS_BUSY',
          error: 'Đang tạo một đoạn âm thanh khác, vui lòng chờ hoàn tất.',
          retryable: true,
        });
        return;
      }

      activeUsers.add(uid);

      const segmentText = targetSeg.text;
      const personalKeys = req.geminiKeys?.personalKeys ?? [];
      const allowSystemFallback = req.geminiKeys?.allowSystemFallback ?? true;
      const systemKey = getSystemKey();

      // Do NOT abort synthesis when the client closes the HTTP connection.
      const serverAbort = new AbortController();
      const timeoutHandle = setTimeout(() => {
        serverAbort.abort();
      }, segmentTimeoutMs);

      const synthesisPromise = synthesizeTtsSegmentWithResilience({
        text: segmentText,
        voicePresetId: targetSeg.voicePresetId,
        voiceMode: targetSeg.voiceMode,
        voiceOverrides,
        genreId,
        isMultiSpeaker: planned.dialogue.isMultiSpeaker,
        personalKeys,
        allowSystemFallback,
        systemKey,
        lockedModel,
        excludeModels,
        signal: serverAbort.signal,
        state: resilienceState,
        ttsGenerateFn: deps.ttsGenerateFn,
      }).finally(() => {
        clearTimeout(timeoutHandle);
        inFlightSegments.delete(flightKey);
        activeUsers.delete(uid);
      });

      inFlightSegments.set(flightKey, synthesisPromise);

      try {
        const result = await synthesisPromise;
        if (!result.ok) {
          if (res.writableEnded || res.destroyed) {
            return;
          }
          const status =
            result.code === 'NO_KEYS' ||
            result.code === 'INVALID_MODEL' ||
            result.code === 'REQUEST_ERROR'
              ? 400
              : 429;
          res.status(status).json({
            ok: false,
            code: result.code,
            error: result.message,
            retryable: result.retryable,
            lockedModel: result.lockedModel ?? null,
            keySlot: result.keySlot ?? null,
            model: result.model ?? null,
          });
          return;
        }

        const cachedEntry: CachedTtsSegment = {
          audioId,
          textHash,
          segmentIndex,
          segmentsTotal: planned.segments.length,
          segmentChars: segmentText.length,
          mp3Buffer: result.mp3Buffer,
          durationMs: result.durationMs,
          model: result.model,
          keySlot: result.keySlot,
          usedSystemFallback: result.usedSystemFallback,
          createdAtMs: Date.now(),
        };
        setCachedSegment(cacheKey, cachedEntry);

        if (!res.writableEnded && !res.destroyed) {
          sendCachedSegment(res, cachedEntry, false);
        }
      } catch (error) {
        if (!res.writableEnded && !res.destroyed) {
          res.status(500).json({
            ok: false,
            code: 'TTS_INTERNAL_ERROR',
            error:
              error instanceof Error
                ? error.message
                : 'Lỗi nội bộ khi tạo âm thanh.',
            retryable: true,
          });
        }
      }
    }
  );

  return router;
}

export const ttsRouter = createTtsRouter();
