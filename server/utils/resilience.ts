import {
  GoogleGenAI,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type Schema,
} from '@google/genai';
import {
  COOLDOWN_429_MS,
  COOLDOWN_5XX_MS,
  COOLDOWN_MODEL_UNAVAILABLE_MS,
  MAX_ATTEMPTS_PER_REQUEST,
  MAX_TOTAL_MS,
  RETRY,
  TEXT_CHAIN,
  type TextModelCandidate,
} from '../config/ai.ts';
import { getKeyCooldownId, redactKeysFromText } from './keyCrypto.ts';

export type KeySlot = number | 'sys';

export interface CandidateSpec {
  keySlot: KeySlot;
  key: string;
  cooldownId: string;
  model: string;
  thinkingLevel?: TextModelCandidate['thinkingLevel'];
  isSystem: boolean;
}

export type ClassifiedErrorKind =
  | 'key_invalid'
  | 'quota'
  | 'model_unavailable'
  | 'transient'
  | 'request'
  | 'aborted';

export interface ClassifiedError {
  kind: ClassifiedErrorKind;
  message: string;
}

export class ResilienceState {
  readonly cooldowns = new Map<string, number>();
  readonly invalidKeys = new Map<string, number>();

  private cooldownKey(cooldownId: string, model: string): string {
    return `${cooldownId}::${model}`;
  }

  isKeyInvalid(cooldownId: string): boolean {
    return this.invalidKeys.has(cooldownId);
  }

  markKeyInvalid(cooldownId: string, nowMs: number): void {
    this.invalidKeys.set(cooldownId, nowMs);
  }

  isOnCooldown(cooldownId: string, model: string, nowMs: number): boolean {
    const key = this.cooldownKey(cooldownId, model);
    const expiresAt = this.cooldowns.get(key);
    if (expiresAt === undefined) {
      return false;
    }
    if (expiresAt <= nowMs) {
      this.cooldowns.delete(key);
      return false;
    }
    return true;
  }

  setCooldown(
    cooldownId: string,
    model: string,
    durationMs: number,
    nowMs: number
  ): void {
    this.cooldowns.set(this.cooldownKey(cooldownId, model), nowMs + durationMs);
  }

  clearAll(): void {
    this.cooldowns.clear();
    this.invalidKeys.clear();
  }
}

export const defaultResilienceState = new ResilienceState();

export function buildCandidateList(options: {
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey?: string | null;
  chain?: readonly TextModelCandidate[];
}): CandidateSpec[] {
  const chain = options.chain ?? TEXT_CHAIN;
  const personalKeys = options.personalKeys
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  const systemKey = options.systemKey?.trim() ?? '';

  const candidates: CandidateSpec[] = [];

  if (personalKeys.length > 0) {
    for (const modelSpec of chain) {
      for (let i = 0; i < personalKeys.length; i += 1) {
        const key = personalKeys[i];
        candidates.push({
          keySlot: i + 1,
          key,
          cooldownId: getKeyCooldownId(key),
          model: modelSpec.model,
          thinkingLevel: modelSpec.thinkingLevel,
          isSystem: false,
        });
      }
    }
  }

  const shouldIncludeSystem =
    systemKey.length > 0 &&
    (personalKeys.length === 0 || options.allowSystemFallback);

  if (shouldIncludeSystem) {
    for (const modelSpec of chain) {
      candidates.push({
        keySlot: 'sys',
        key: systemKey,
        cooldownId: 'sys',
        model: modelSpec.model,
        thinkingLevel: modelSpec.thinkingLevel,
        isSystem: true,
      });
    }
  }

  return candidates;
}

function extractHttpStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null) {
    const rec = error as Record<string, unknown>;
    if (typeof rec.status === 'number') {
      return rec.status;
    }
    if (typeof rec.statusCode === 'number') {
      return rec.statusCode;
    }
    if (typeof rec.code === 'number') {
      return rec.code;
    }
  }
  return undefined;
}

export function classifyGeminiError(
  error: unknown,
  keysToRedact: readonly string[] = []
): ClassifiedError {
  if (
    error instanceof Error &&
    (error.name === 'AbortError' ||
      error.message.toLowerCase().includes('aborted'))
  ) {
    return {
      kind: 'aborted',
      message: 'Yêu cầu đã được dừng theo thao tác của bạn.',
    };
  }

  const status = extractHttpStatus(error);
  const raw = error instanceof Error ? error.message : String(error);
  const clean = redactKeysFromText(raw, keysToRedact);
  const upper = clean.toUpperCase();

  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    status === 401 ||
    status === 403 ||
    /\b401\b/.test(upper) ||
    /\b403\b/.test(upper)
  ) {
    return {
      kind: 'key_invalid',
      message: 'API key không hợp lệ hoặc không có quyền truy cập Gemini API.',
    };
  }

  if (
    status === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    /\b429\b/.test(upper)
  ) {
    return {
      kind: 'quota',
      message: 'Đang hết hạn mức hoặc bị giới hạn tốc độ (429).',
    };
  }

  if (upper.includes('NOT_FOUND') || status === 404 || /\b404\b/.test(upper)) {
    return {
      kind: 'model_unavailable',
      message: `Model Gemini hiện không khả dụng trên key này (404), đang tự chuyển sang model khác: ${clean.slice(0, 140)}`,
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /\b(500|502|503|504)\b/.test(upper) ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('INTERNAL') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('ECONNRESET') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('FETCH FAILED')
  ) {
    return {
      kind: 'transient',
      message: 'Máy chủ AI tạm thời quá tải hoặc gián đoạn kết nối.',
    };
  }

  if (
    status === 400 ||
    /\b400\b/.test(upper) ||
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('SAFETY') ||
    upper.includes('BLOCKED') ||
    upper.includes('PROHIBITED_CONTENT') ||
    upper.includes('RECITATION')
  ) {
    return {
      kind: 'request',
      message: `Yêu cầu bị từ chối hoặc nội dung chạm bộ lọc an toàn: ${clean.slice(0, 180)}`,
    };
  }

  return {
    kind: 'transient',
    message: clean.slice(0, 180) || 'Lỗi kết nối Gemini API.',
  };
}

export interface TextStreamAttemptParams {
  candidate: CandidateSpec;
  systemInstruction: string;
  userPrompt: string;
  maxOutputTokens: number;
  thinkingLevelOverride?: TextModelCandidate['thinkingLevel'];
  signal: AbortSignal;
}

export type StreamCandidateFn = (
  params: TextStreamAttemptParams
) => AsyncIterable<string>;

async function* defaultStreamCandidate(
  params: TextStreamAttemptParams
): AsyncIterable<string> {
  const ai = new GoogleGenAI({
    apiKey: params.candidate.key,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const config: Record<string, unknown> = {
    systemInstruction: params.systemInstruction,
    maxOutputTokens: params.maxOutputTokens,
    abortSignal: params.signal,
  };

  if (params.candidate.thinkingLevel) {
    config.thinkingConfig = {
      thinkingLevel: params.thinkingLevelOverride ?? params.candidate.thinkingLevel,
    };
  }

  const stream = await ai.models.generateContentStream({
    model: params.candidate.model,
    contents: params.userPrompt,
    config,
  });

  for await (const chunk of stream) {
    if (params.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const resp = chunk as GenerateContentResponse;
    const text = resp.text;
    if (typeof text === 'string' && text.length > 0) {
      yield text;
    }
  }
}

export interface ResilienceRunOptions {
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey?: string | null;
  chain?: readonly TextModelCandidate[];
  systemInstruction: string;
  userPrompt: string;
  maxOutputTokens: number;
  thinkingLevelOverride?: TextModelCandidate['thinkingLevel'];
  signal: AbortSignal;
  onStartCandidate?: (candidate: CandidateSpec) => void;
  onChunk: (text: string) => void;
  state?: ResilienceState;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  streamFn?: StreamCandidateFn;
}

export interface ResilienceSuccess {
  ok: true;
  model: string;
  keySlot: KeySlot;
  usedSystemFallback: boolean;
  attemptsUsed: number;
}

export interface ResilienceFailure {
  ok: false;
  code: string;
  message: string;
  retryable: boolean;
  keySlot?: KeySlot;
  model?: string;
  partialTextEmitted: boolean;
  attemptsUsed: number;
}

export type ResilienceResult = ResilienceSuccess | ResilienceFailure;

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

export async function runWithTextResilience(
  options: ResilienceRunOptions
): Promise<ResilienceResult> {
  const state = options.state ?? defaultResilienceState;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? (() => Math.random());
  const streamFn = options.streamFn ?? defaultStreamCandidate;

  const personalKeys = options.personalKeys
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  const allKeysToRedact = [
    ...personalKeys,
    ...(options.systemKey ? [options.systemKey] : []),
  ];

  const candidates = buildCandidateList({
    personalKeys,
    allowSystemFallback: options.allowSystemFallback,
    systemKey: options.systemKey,
    chain: options.chain,
  });

  if (candidates.length === 0) {
    return {
      ok: false,
      code: 'NO_KEYS',
      message:
        'Chưa có API key khả dụng. Hãy thêm key cá nhân ở mục Cá nhân hóa hoặc cấu hình GEMINI_API_KEY trên máy chủ.',
      retryable: false,
      partialTextEmitted: false,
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
        message: 'Đã dừng tạo nội dung.',
        retryable: false,
        partialTextEmitted: false,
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
            ? 'Key hệ thống đang tạm nghỉ do hết hạn mức hoặc lỗi tạm thời'
            : `Key số ${candidate.keySlot} đang tạm nghỉ do hết hạn mức hoặc lỗi tạm thời`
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
        message:
          'Quá thời gian chờ phản hồi đầu tiên từ máy chủ AI (90 giây). Vui lòng thử lại.',
        retryable: true,
        partialTextEmitted: false,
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
          message: 'Đã dừng tạo nội dung.',
          retryable: false,
          partialTextEmitted: false,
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
          message:
            'Quá thời gian chờ phản hồi đầu tiên từ máy chủ AI (90 giây). Vui lòng thử lại.',
          retryable: true,
          partialTextEmitted: false,
          attemptsUsed,
        };
      }

      let emittedFirstByte = false;
      try {
        options.onStartCandidate?.(candidate);
        const iterator = streamFn({
          candidate,
          systemInstruction: options.systemInstruction,
          userPrompt: options.userPrompt,
          maxOutputTokens: options.maxOutputTokens,
          thinkingLevelOverride: options.thinkingLevelOverride,
          signal: options.signal,
        });

        for await (const chunkText of iterator) {
          if (chunkText.length > 0) {
            emittedFirstByte = true;
            options.onChunk(chunkText);
          }
        }

        return {
          ok: true,
          model: candidate.model,
          keySlot: candidate.keySlot,
          usedSystemFallback:
            candidate.isSystem && personalKeys.length > 0,
          attemptsUsed,
        };
      } catch (error) {
        if (options.signal.aborted) {
          return {
            ok: false,
            code: 'CANCELLED',
            message: 'Đã dừng tạo nội dung.',
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            partialTextEmitted: emittedFirstByte,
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
            partialTextEmitted: emittedFirstByte,
            attemptsUsed,
          };
        }

        // Mid-stream interruption AFTER first byte: keep partial text, do NOT auto-switch candidates
        if (emittedFirstByte) {
          return {
            ok: false,
            code: 'STREAM_INTERRUPTED',
            message:
              'Luồng truyền văn bản bị gián đoạn giữa chừng. Phần chữ đã hiện được giữ nguyên.',
            retryable: true,
            keySlot: candidate.keySlot,
            model: candidate.model,
            partialTextEmitted: true,
            attemptsUsed: attemptsUsed + 1,
          };
        }

        attemptsUsed += 1;

        if (classified.kind === 'request') {
          return {
            ok: false,
            code: 'REQUEST_ERROR',
            message: classified.message,
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            partialTextEmitted: false,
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
              ? 'Key hệ thống hết hạn mức (429)'
              : `Key số ${candidate.keySlot} hết hạn mức (429)`;
          slotReasonMap.set(candidate.keySlot, label);
          shouldMoveNextCandidate = true;
          break;
        }

        if (classified.kind === 'model_unavailable') {
          state.setCooldown(
            candidate.cooldownId,
            candidate.model,
            COOLDOWN_MODEL_UNAVAILABLE_MS,
            now()
          );
          const label =
            candidate.keySlot === 'sys'
              ? `Key hệ thống chưa hỗ trợ ${candidate.model} (404)`
              : `Key số ${candidate.keySlot} chưa hỗ trợ ${candidate.model} (404)`;
          slotReasonMap.set(candidate.keySlot, label);
          shouldMoveNextCandidate = true;
          break;
        }

        // Transient 5xx/network on init: retry up to 2 times with jittered increasing delay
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
              message: 'Đã dừng tạo nội dung.',
              retryable: false,
              partialTextEmitted: false,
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
            ? 'Key hệ thống gặp lỗi máy chủ tạm thời'
            : `Key số ${candidate.keySlot} gặp lỗi máy chủ tạm thời`;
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

  return {
    ok: false,
    code: 'ALL_CANDIDATES_EXHAUSTED',
    message: `Mọi key đang hết hạn mức hoặc tạm gián đoạn${detail}.${fallbackHint}`,
    retryable: true,
    partialTextEmitted: false,
    attemptsUsed,
  };
}

export interface JsonCandidateAttemptParams {
  candidate: CandidateSpec;
  systemInstruction: string;
  userPrompt: string;
  responseSchema: Schema;
  maxOutputTokens: number;
  signal: AbortSignal;
}

export type GenerateJsonCandidateFn = (
  params: JsonCandidateAttemptParams
) => Promise<string>;

async function defaultGenerateJsonCandidate(
  params: JsonCandidateAttemptParams
): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: params.candidate.key,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const config: GenerateContentConfig = {
    systemInstruction: params.systemInstruction,
    maxOutputTokens: params.maxOutputTokens,
    abortSignal: params.signal,
    responseMimeType: 'application/json',
    responseSchema: params.responseSchema,
  };

  if (params.candidate.thinkingLevel) {
    config.thinkingConfig = {
      thinkingLevel: params.candidate.thinkingLevel,
    };
  }

  const response = await ai.models.generateContent({
    model: params.candidate.model,
    contents: params.userPrompt,
    config,
  });

  return typeof response.text === 'string' ? response.text : '';
}

export interface ResilienceJsonOptions {
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey?: string | null;
  chain?: readonly TextModelCandidate[];
  systemInstruction: string;
  userPrompt: string;
  responseSchema: Schema;
  maxOutputTokens: number;
  signal: AbortSignal;
  state?: ResilienceState;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  generateJsonFn?: GenerateJsonCandidateFn;
}

export interface ResilienceJsonSuccess {
  ok: true;
  rawText: string;
  model: string;
  keySlot: KeySlot;
  usedSystemFallback: boolean;
  attemptsUsed: number;
}

export type ResilienceJsonResult = ResilienceJsonSuccess | ResilienceFailure;

export async function runWithTextJsonResilience(
  options: ResilienceJsonOptions
): Promise<ResilienceJsonResult> {
  const state = options.state ?? defaultResilienceState;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? (() => Math.random());
  const generateJsonFn = options.generateJsonFn ?? defaultGenerateJsonCandidate;

  const personalKeys = options.personalKeys
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  const allKeysToRedact = [
    ...personalKeys,
    ...(options.systemKey ? [options.systemKey] : []),
  ];

  const candidates = buildCandidateList({
    personalKeys,
    allowSystemFallback: options.allowSystemFallback,
    systemKey: options.systemKey,
    chain: options.chain,
  });

  if (candidates.length === 0) {
    return {
      ok: false,
      code: 'NO_KEYS',
      message:
        'Chưa có API key khả dụng. Hãy thêm key cá nhân ở mục Cá nhân hóa hoặc cấu hình GEMINI_API_KEY trên máy chủ.',
      retryable: false,
      partialTextEmitted: false,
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
        message: 'Đã dừng gợi ý ý tưởng.',
        retryable: false,
        partialTextEmitted: false,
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
            ? 'Key hệ thống đang tạm nghỉ do hết hạn mức hoặc lỗi tạm thời'
            : `Key số ${candidate.keySlot} đang tạm nghỉ do hết hạn mức hoặc lỗi tạm thời`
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
        message:
          'Quá thời gian chờ phản hồi từ máy chủ AI (90 giây). Vui lòng thử lại.',
        retryable: true,
        partialTextEmitted: false,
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
          message: 'Đã dừng gợi ý ý tưởng.',
          retryable: false,
          partialTextEmitted: false,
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
          message:
            'Quá thời gian chờ phản hồi từ máy chủ AI (90 giây). Vui lòng thử lại.',
          retryable: true,
          partialTextEmitted: false,
          attemptsUsed,
        };
      }

      try {
        const rawText = await generateJsonFn({
          candidate,
          systemInstruction: options.systemInstruction,
          userPrompt: options.userPrompt,
          responseSchema: options.responseSchema,
          maxOutputTokens: options.maxOutputTokens,
          signal: options.signal,
        });

        return {
          ok: true,
          rawText,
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
            message: 'Đã dừng gợi ý ý tưởng.',
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            partialTextEmitted: false,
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
            partialTextEmitted: false,
            attemptsUsed,
          };
        }

        attemptsUsed += 1;

        if (classified.kind === 'request') {
          return {
            ok: false,
            code: 'REQUEST_ERROR',
            message: classified.message,
            retryable: false,
            keySlot: candidate.keySlot,
            model: candidate.model,
            partialTextEmitted: false,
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
              ? 'Key hệ thống hết hạn mức (429)'
              : `Key số ${candidate.keySlot} hết hạn mức (429)`;
          slotReasonMap.set(candidate.keySlot, label);
          shouldMoveNextCandidate = true;
          break;
        }

        if (classified.kind === 'model_unavailable') {
          state.setCooldown(
            candidate.cooldownId,
            candidate.model,
            COOLDOWN_MODEL_UNAVAILABLE_MS,
            now()
          );
          const label =
            candidate.keySlot === 'sys'
              ? `Key hệ thống chưa hỗ trợ ${candidate.model} (404)`
              : `Key số ${candidate.keySlot} chưa hỗ trợ ${candidate.model} (404)`;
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
              message: 'Đã dừng gợi ý ý tưởng.',
              retryable: false,
              partialTextEmitted: false,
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
            ? 'Key hệ thống gặp lỗi máy chủ tạm thời'
            : `Key số ${candidate.keySlot} gặp lỗi máy chủ tạm thời`;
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

  return {
    ok: false,
    code: 'ALL_CANDIDATES_EXHAUSTED',
    message: `Mọi key đang hết hạn mức hoặc tạm gián đoạn${detail}.${fallbackHint}`,
    retryable: true,
    partialTextEmitted: false,
    attemptsUsed,
  };
}
