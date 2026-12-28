import { GoogleGenAI, Modality, Type } from '@google/genai';
import {
  AUDIO_MP3_KBPS,
  AUDIO_SAMPLE_RATE,
  COOLDOWN_429_MS,
  COOLDOWN_5XX_MS,
  MAX_ATTEMPTS_PER_REQUEST,
  MAX_TOTAL_MS,
  RETRY,
  TTS_CHAIN,
  TTS_TEXT_PART_MAX_CHARS,
} from '../../config/ai.ts';
import { getKeyCooldownId, redactKeysFromText } from '../../utils/keyCrypto.ts';
import {
  classifyGeminiError,
  defaultResilienceState,
  type KeySlot,
  type ResilienceState,
} from '../../utils/resilience.ts';
import {
  encodePcm16ToMp3,
  inspectMp3Frames,
  parseWavToPcm16,
  pcmBytesToInt16,
} from './codec.ts';
import { resolveRhythmForGenre } from './rhythm.ts';
import {
  applyPauseTagsForTts,
  sanitizeTtsInlineTags,
  splitSegmentIntoStyledParts,
} from './textPrep.ts';
import {
  buildCombinedTtsStylePrompt,
  resolveVoiceDeliveryMode,
  resolveVoicePreset,
  type VoiceDeliveryMode,
} from './voices.ts';

export interface TtsCandidateSpec {
  keySlot: KeySlot;
  key: string;
  cooldownId: string;
  model: string;
  isSystem: boolean;
}

export interface TtsStyledPartPayload {
  text: string;
  stylePrompt: string;
}

export interface TtsSynthesizeCallParams {
  candidate: TtsCandidateSpec;
  text: string;
  textParts?: readonly string[];
  styledParts?: readonly TtsStyledPartPayload[];
  voiceName: string;
  stylePrompt: string;
  signal: AbortSignal;
}

export interface TtsRawAudioResponse {
  audioBytes: Buffer;
  mimeType: string;
}

export type TtsGenerateFn = (
  params: TtsSynthesizeCallParams
) => Promise<TtsRawAudioResponse>;

export function buildTtsCandidateList(options: {
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey?: string | null;
  lockedModel?: string;
  excludeModels?: readonly string[];
}): TtsCandidateSpec[] {
  const excluded = new Set(
    (options.excludeModels ?? []).map((m) => m.trim()).filter(Boolean)
  );

  let models: string[];
  if (options.lockedModel && options.lockedModel.trim()) {
    const locked = options.lockedModel.trim();
    if (!(TTS_CHAIN as readonly string[]).includes(locked) || excluded.has(locked)) {
      models = [];
    } else {
      models = [locked];
    }
  } else {
    models = (TTS_CHAIN as readonly string[]).filter((m) => !excluded.has(m));
  }

  const personalKeys = options.personalKeys
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  const systemKey = options.systemKey?.trim() ?? '';

  const candidates: TtsCandidateSpec[] = [];

  if (personalKeys.length > 0) {
    for (const model of models) {
      for (let i = 0; i < personalKeys.length; i += 1) {
        const key = personalKeys[i];
        candidates.push({
          keySlot: i + 1,
          key,
          cooldownId: getKeyCooldownId(key),
          model,
          isSystem: false,
        });
      }
    }
  }

  const shouldIncludeSystem =
    systemKey.length > 0 &&
    (personalKeys.length === 0 || options.allowSystemFallback);

  if (shouldIncludeSystem) {
    for (const model of models) {
      candidates.push({
        keySlot: 'sys',
        key: systemKey,
        cooldownId: 'sys',
        model,
        isSystem: true,
      });
    }
  }

  return candidates;
}

async function defaultTtsGenerate(
  params: TtsSynthesizeCallParams
): Promise<TtsRawAudioResponse> {
  // Dedicated TTS client using v1beta API (completely separate from text service)
  const ttsAi = new GoogleGenAI({
    apiKey: params.candidate.key,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const partsPayload: readonly TtsStyledPartPayload[] =
    params.styledParts && params.styledParts.length > 0
      ? params.styledParts
      : (params.textParts && params.textParts.length > 0
          ? params.textParts
          : [params.text]
        ).map((partText) => ({
          text: partText,
          stylePrompt: params.stylePrompt,
        }));

  const response = await ttsAi.models.generateContent({
    model: params.candidate.model,
    contents: [
      {
        role: 'user',
        parts: partsPayload.map((part) => ({
          text: part.text,
          speechMetadata: {
            style: part.stylePrompt,
          },
        })),
      },
    ],
    config: {
      abortSignal: params.signal,
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: params.voiceName,
          },
        },
      },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part.inlineData;
    if (inline?.data && typeof inline.data === 'string') {
      return {
        audioBytes: Buffer.from(inline.data, 'base64'),
        mimeType: inline.mimeType || 'audio/wav',
      };
    }
  }

  throw new Error('Máy chủ TTS không trả về dữ liệu âm thanh.');
}

// Keep Type import usage clean if schema helpers aren't needed, avoid unused import lint error
void Type;

export function convertRawTtsAudioToMp3(raw: TtsRawAudioResponse): {
  mp3Buffer: Buffer;
  durationMs: number;
} {
  const bytes = raw.audioBytes;
  if (!bytes || bytes.length < 16) {
    throw new Error('Dữ liệu âm thanh từ TTS quá ngắn hoặc rỗng.');
  }

  let pcmSamples: Int16Array;
  let sampleRate = AUDIO_SAMPLE_RATE;

  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF') {
    const parsed = parseWavToPcm16(bytes);
    pcmSamples = parsed.pcmSamples;
    sampleRate = parsed.sampleRate;
  } else {
    // Fallback for raw L16 PCM payloads (e.g. audio/L16;rate=24000)
    const rateMatch = raw.mimeType.match(/rate=(\d+)/i);
    if (rateMatch && rateMatch[1]) {
      const parsedRate = Number(rateMatch[1]);
      if (Number.isFinite(parsedRate) && parsedRate > 0) {
        sampleRate = parsedRate;
      }
    }
    pcmSamples = pcmBytesToInt16(bytes);
  }

  const encoded = encodePcm16ToMp3(pcmSamples, sampleRate, AUDIO_MP3_KBPS);
  const inspected = inspectMp3Frames(encoded.mp3Buffer);

  return {
    mp3Buffer: encoded.mp3Buffer,
    durationMs: Math.max(encoded.durationMs, inspected.estimatedDurationMs),
  };
}

export interface SynthesizeTtsSegmentOptions {
  text: string;
  voicePresetId?: string;
  voiceMode?: VoiceDeliveryMode;
  voiceOverrides?: Readonly<Record<string, unknown>>;
  genreId?: string;
  isMultiSpeaker?: boolean;
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey?: string | null;
  lockedModel?: string;
  excludeModels?: readonly string[];
  signal: AbortSignal;
  state?: ResilienceState;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  ttsGenerateFn?: TtsGenerateFn;
}

export interface TtsSynthesisSuccess {
  ok: true;
  mp3Buffer: Buffer;
  durationMs: number;
  model: string;
  keySlot: KeySlot;
  usedSystemFallback: boolean;
  attemptsUsed: number;
}

export interface TtsSynthesisFailure {
  ok: false;
  code:
    | 'NO_KEYS'
    | 'INVALID_MODEL'
    | 'CANCELLED'
    | 'TIMEOUT_BUDGET'
    | 'REQUEST_ERROR'
    | 'MODEL_LOCKED_EXHAUSTED'
    | 'ALL_TTS_EXHAUSTED';
  message: string;
  retryable: boolean;
  lockedModel?: string;
  keySlot?: KeySlot;
  model?: string;
  attemptsUsed: number;
}

export type TtsSynthesisResult = TtsSynthesisSuccess | TtsSynthesisFailure;

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function synthesizeTtsSegmentWithResilience(
  options: SynthesizeTtsSegmentOptions
): Promise<TtsSynthesisResult> {
  const state = options.state ?? defaultResilienceState;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? (() => Math.random());
  const ttsGenerateFn = options.ttsGenerateFn ?? defaultTtsGenerate;

  const voice = resolveVoicePreset(
    options.voicePresetId,
    options.voiceOverrides
  );
  const voiceMode = resolveVoiceDeliveryMode(voice, options.voiceMode);
  const rhythm = resolveRhythmForGenre(options.genreId);
  const combinedStylePrompt = buildCombinedTtsStylePrompt(
    voice,
    rhythm,
    voiceMode
  );
  const ttsPayloadText = applyPauseTagsForTts(options.text);
  const personalKeys = options.personalKeys
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  const allKeysToRedact = [
    ...personalKeys,
    ...(options.systemKey ? [options.systemKey] : []),
  ];

  if (
    options.lockedModel &&
    !(TTS_CHAIN as readonly string[]).includes(options.lockedModel.trim())
  ) {
    return {
      ok: false,
      code: 'INVALID_MODEL',
      message: 'Model TTS yêu cầu không nằm trong cấu hình hệ thống.',
      retryable: false,
      lockedModel: options.lockedModel,
      attemptsUsed: 0,
    };
  }

  const candidates = buildTtsCandidateList({
    personalKeys,
    allowSystemFallback: options.allowSystemFallback,
    systemKey: options.systemKey,
    lockedModel: options.lockedModel,
    excludeModels: options.excludeModels,
  });

  if (candidates.length === 0) {
    const hasAnyKey = personalKeys.length > 0 || Boolean(options.systemKey?.trim());
    if (!hasAnyKey) {
      return {
        ok: false,
        code: 'NO_KEYS',
        message:
          'Chưa có API key khả dụng cho TTS. Hãy thêm key cá nhân ở mục Cá nhân hóa hoặc cấu hình GEMINI_API_KEY trên máy chủ.',
        retryable: false,
        attemptsUsed: 0,
      };
    }
    return {
      ok: false,
      code: 'ALL_TTS_EXHAUSTED',
      message:
        'Không còn model TTS khả dụng trong chuỗi dự phòng. Bạn có thể nghe bằng giọng trình duyệt.',
      retryable: false,
      attemptsUsed: 0,
    };
  }

  const startMs = now();
  let attemptsUsed = 0;
  const slotReasonMap = new Map<KeySlot, string>();

  for (const candidate of candidates) {
    if (options.signal.aborted) {
      return {
        ok: false,
        code: 'CANCELLED',
        message: 'Đã dừng tạo âm thanh.',
        retryable: false,
        attemptsUsed,
      };
    }

    if (state.isKeyInvalid(candidate.cooldownId)) {
      if (!slotReasonMap.has(candidate.keySlot)) {
        slotReasonMap.set(
          candidate.keySlot,
          candidate.keySlot === 'sys'
            ? 'Key hệ thống không hợp lệ'
            : `Key số ${candidate.keySlot} không hợp lệ`
        );
      }
      continue;
    }

    const currentNow = now();
    if (state.isOnCooldown(candidate.cooldownId, candidate.model, currentNow)) {
      if (!slotReasonMap.has(candidate.keySlot)) {
        slotReasonMap.set(
          candidate.keySlot,
          candidate.keySlot === 'sys'
            ? 'Key hệ thống đang tạm nghỉ do hết hạn mức TTS'
            : `Key số ${candidate.keySlot} đang tạm nghỉ do hết hạn mức TTS`
        );
      }
      continue;
    }

    if (attemptsUsed >= MAX_ATTEMPTS_PER_REQUEST) {
      break;
    }
    if (currentNow - startMs >= MAX_TOTAL_MS) {
      return {
        ok: false,
        code: 'TIMEOUT_BUDGET',
        message: 'Quá thời gian chờ phản hồi từ máy chủ TTS (90 giây). Vui lòng thử lại.',
        retryable: true,
        attemptsUsed,
      };
    }

    let transientRetryCount = 0;
    let shouldMoveNextCandidate = false;

    while (!shouldMoveNextCandidate) {
      if (options.signal.aborted) {
        return {
          ok: false,
          code: 'CANCELLED',
          message: 'Đã dừng tạo âm thanh.',
          retryable: false,
          attemptsUsed,
        };
      }
      if (attemptsUsed >= MAX_ATTEMPTS_PER_REQUEST) {
        shouldMoveNextCandidate = true;
        break;
      }
      if (now() - startMs >= MAX_TOTAL_MS) {
        return {
          ok: false,
          code: 'TIMEOUT_BUDGET',
          message: 'Quá thời gian chờ phản hồi từ máy chủ TTS (90 giây). Vui lòng thử lại.',
          retryable: true,
          attemptsUsed,
        };
      }

      try {
        const isFlagshipTtsModel = candidate.model === TTS_CHAIN[0];
        const candidateText = sanitizeTtsInlineTags(ttsPayloadText, {
          allowExpressiveTags: voice.allowExpressiveTags,
          isFlagshipTtsModel,
          voicePresetId: voice.id,
          voiceMode,
          isMultiSpeaker: options.isMultiSpeaker,
        });
        const rawStyledParts = splitSegmentIntoStyledParts(
          candidateText,
          TTS_TEXT_PART_MAX_CHARS,
          voice.allowExpressiveTags && isFlagshipTtsModel
        );
        const styledParts: TtsStyledPartPayload[] = rawStyledParts.map((part) => ({
          text: part.text,
          stylePrompt: part.emotionCue
            ? buildCombinedTtsStylePrompt(voice, rhythm, voiceMode, {
                emotionCue: part.emotionCue,
              })
            : combinedStylePrompt,
        }));
        const candidateParts = styledParts.map((part) => part.text);

        const rawAudio = await ttsGenerateFn({
          candidate,
          text: candidateText,
          textParts: candidateParts,
          styledParts,
          voiceName: voice.voiceName,
          stylePrompt: combinedStylePrompt,
          signal: options.signal,
        });

        const mp3 = convertRawTtsAudioToMp3(rawAudio);
        return {
          ok: true,
          mp3Buffer: mp3.mp3Buffer,
          durationMs: mp3.durationMs,
          model: candidate.model,
          keySlot: candidate.keySlot,
          usedSystemFallback: candidate.isSystem && personalKeys.length > 0,
          attemptsUsed,
        };
      } catch (error) {
        if (options.signal.aborted) {
          return {
            ok: false,
            code: 'CANCELLED',
            message: 'Đã dừng tạo âm thanh.',
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            attemptsUsed,
          };
        }

        const classified = classifyGeminiError(error, allKeysToRedact);
        if (classified.kind === 'aborted') {
          return {
            ok: false,
            code: 'CANCELLED',
            message: classified.message,
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            attemptsUsed,
          };
        }

        attemptsUsed += 1;

        if (classified.kind === 'request') {
          const clean = redactKeysFromText(
            error instanceof Error ? error.message : String(error),
            allKeysToRedact
          );
          return {
            ok: false,
            code: 'REQUEST_ERROR',
            message: clean.slice(0, 220) || classified.message,
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            attemptsUsed,
          };
        }

        if (classified.kind === 'key_invalid') {
          state.markKeyInvalid(candidate.cooldownId, now());
          const label =
            candidate.keySlot === 'sys'
              ? 'Key hệ thống không hợp lệ'
              : `Key số ${candidate.keySlot} không hợp lệ`;
          slotReasonMap.set(candidate.keySlot, label);
          shouldMoveNextCandidate = true;
          break;
        }

        if (classified.kind === 'quota') {
          state.setCooldown(
            candidate.cooldownId,
            candidate.model,
            COOLDOWN_429_MS,
            now()
          );
          const label =
            candidate.keySlot === 'sys'
              ? 'Key hệ thống hết hạn mức TTS (429)'
              : `Key số ${candidate.keySlot} hết hạn mức TTS (429)`;
          slotReasonMap.set(candidate.keySlot, label);
          shouldMoveNextCandidate = true;
          break;
        }

        if (transientRetryCount < RETRY.maxRetries) {
          const baseDelay =
            RETRY.delaysMs[transientRetryCount] ??
            RETRY.delaysMs[RETRY.delaysMs.length - 1];
          const jitter = Math.round((random() * 2 - 1) * RETRY.jitterMs);
          const delayMs = Math.max(100, baseDelay + jitter);
          transientRetryCount += 1;

          if (attemptsUsed >= MAX_ATTEMPTS_PER_REQUEST) {
            shouldMoveNextCandidate = true;
            break;
          }

          try {
            await sleep(delayMs, options.signal);
          } catch {
            return {
              ok: false,
              code: 'CANCELLED',
              message: 'Đã dừng tạo âm thanh.',
              retryable: false,
              attemptsUsed,
            };
          }
          continue;
        }

        state.setCooldown(
          candidate.cooldownId,
          candidate.model,
          COOLDOWN_5XX_MS,
          now()
        );
        const label =
          candidate.keySlot === 'sys'
            ? 'Key hệ thống gặp lỗi máy chủ TTS tạm thời'
            : `Key số ${candidate.keySlot} gặp lỗi máy chủ TTS tạm thời`;
        slotReasonMap.set(candidate.keySlot, label);
        shouldMoveNextCandidate = true;
      }
    }

    if (attemptsUsed >= MAX_ATTEMPTS_PER_REQUEST) {
      break;
    }
  }

  const reasons = Array.from(slotReasonMap.values());
  const detail = reasons.length > 0 ? ` (${reasons.join('; ')})` : '';
  const fallbackHint =
    personalKeys.length > 0 && !options.allowSystemFallback
      ? ' Công tắc dùng key hệ thống đang tắt.'
      : '';

  if (options.lockedModel) {
    return {
      ok: false,
      code: 'MODEL_LOCKED_EXHAUSTED',
      lockedModel: options.lockedModel,
      message: `Model ${options.lockedModel} đã hết hạn mức ở mọi key hiện tại${detail}.${fallbackHint} Bạn có thể bấm "Tạo lại bằng model kế".`,
      retryable: true,
      attemptsUsed,
    };
  }

  return {
    ok: false,
    code: 'ALL_TTS_EXHAUSTED',
    message: `Mọi key và model TTS đều đang hết hạn mức hoặc tạm gián đoạn${detail}.${fallbackHint}`,
    retryable: true,
    attemptsUsed,
  };
}
