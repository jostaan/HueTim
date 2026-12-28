import { useEffect, useState } from 'react';
import { STORAGE_KEYS } from '../config/app.ts';
import {
  buildApiHeaders,
  cancelServerJob,
  fetchServerJobStatus,
} from './api.ts';
import { recordError } from './errorLog.ts';
import type { GlossaryItem, UserProfile } from './store.ts';

export type GenerationTask = 'outline' | 'draft' | 'section' | 'script';
export type GenerationStatus =
  | 'idle'
  | 'connecting'
  | 'streaming'
  | 'done'
  | 'error'
  | 'cancelled';

export interface StartGenerationRequest {
  contentId: string;
  task: GenerationTask;
  title?: string;
  idea?: string;
  genreId: string;
  styleId: string;
  outline?: string;
  currentText?: string;
  note?: string;
  target?: string;
  profile?: Partial<UserProfile>;
  glossary?: Array<
    Pick<GlossaryItem, 'term' | 'definition' | 'usage' | 'source' | 'verified'>
  >;
  mode: 'replace' | 'candidate';
}

export interface GenerationState {
  status: GenerationStatus;
  jobId: string | null;
  contentId: string | null;
  task: GenerationTask | null;
  mode: 'replace' | 'candidate';
  targetOriginal: string | null;
  streamText: string;
  suggestedTitle: string | null;
  model: string | null;
  keySlot: number | 'sys' | null;
  usedSystemFallback: boolean;
  errorMessage: string | null;
  retryable: boolean;
  lastRequest: StartGenerationRequest | null;
}

export interface PersistedGenerationRecovery {
  status: GenerationStatus;
  jobId: string | null;
  contentId: string;
  task: GenerationTask;
  mode: 'replace' | 'candidate';
  targetOriginal: string | null;
  streamText: string;
  suggestedTitle: string | null;
  model: string | null;
  keySlot: number | 'sys' | null;
  usedSystemFallback: boolean;
  errorMessage: string | null;
  retryable: boolean;
  updatedAt: number;
}

const INITIAL_STATE: GenerationState = {
  status: 'idle',
  jobId: null,
  contentId: null,
  task: null,
  mode: 'replace',
  targetOriginal: null,
  streamText: '',
  suggestedTitle: null,
  model: null,
  keySlot: null,
  usedSystemFallback: false,
  errorMessage: null,
  retryable: false,
  lastRequest: null,
};

const RECOVERY_SAVE_THROTTLE_MS = 600;
const RECOVERY_TTL_MS = 6 * 3_600_000;
const STREAM_STALL_MS = 22_000;

type Listener = (state: GenerationState) => void;
type SystemFallbackListener = (message: string) => void;

let state: GenerationState = { ...INITIAL_STATE };
const listeners = new Set<Listener>();
const fallbackListeners = new Set<SystemFallbackListener>();
let activeAbortController: AbortController | null = null;
let wakeLockSentinel: WakeLockSentinel | null = null;
let systemNoticeShownForJob = new Set<string>();
let lifecycleAttached = false;
let lastRecoverySaveMs = 0;
let recoverySaveTimer: ReturnType<typeof setTimeout> | null = null;
let stallTimer: ReturnType<typeof setTimeout> | null = null;

function emit(): void {
  const snapshot = { ...state };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function setState(patch: Partial<GenerationState>): void {
  state = { ...state, ...patch };
  emit();
}

export function saveGenerationRecovery(
  snapshot: GenerationState = state,
  nowMs = Date.now()
): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  if (!snapshot.contentId || !snapshot.task || snapshot.status === 'idle') {
    return;
  }
  // Only persist when we either have a jobId to recover or real generated text to protect
  if (!snapshot.jobId && snapshot.streamText.trim().length === 0) {
    return;
  }
  const record: PersistedGenerationRecovery = {
    status: snapshot.status,
    jobId: snapshot.jobId,
    contentId: snapshot.contentId,
    task: snapshot.task,
    mode: snapshot.mode,
    targetOriginal: snapshot.targetOriginal,
    streamText: snapshot.streamText,
    suggestedTitle: snapshot.suggestedTitle,
    model: snapshot.model,
    keySlot: snapshot.keySlot,
    usedSystemFallback: snapshot.usedSystemFallback,
    errorMessage: snapshot.errorMessage,
    retryable: snapshot.retryable,
    updatedAt: nowMs,
  };
  try {
    localStorage.setItem(STORAGE_KEYS.activeGen, JSON.stringify(record));
    lastRecoverySaveMs = nowMs;
  } catch {
    // Ignore storage quota errors
  }
}

function scheduleRecoverySave(): void {
  const nowMs = Date.now();
  if (nowMs - lastRecoverySaveMs >= RECOVERY_SAVE_THROTTLE_MS) {
    if (recoverySaveTimer) {
      clearTimeout(recoverySaveTimer);
      recoverySaveTimer = null;
    }
    saveGenerationRecovery(state, nowMs);
    return;
  }
  if (recoverySaveTimer) {
    return;
  }
  const waitMs = Math.max(80, RECOVERY_SAVE_THROTTLE_MS - (nowMs - lastRecoverySaveMs));
  recoverySaveTimer = setTimeout(() => {
    recoverySaveTimer = null;
    saveGenerationRecovery(state);
  }, waitMs);
}

export function readGenerationRecovery(
  contentId?: string,
  nowMs = Date.now()
): PersistedGenerationRecovery | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEYS.activeGen);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedGenerationRecovery>;
    if (
      !parsed ||
      typeof parsed.contentId !== 'string' ||
      typeof parsed.task !== 'string' ||
      typeof parsed.updatedAt !== 'number'
    ) {
      return null;
    }
    if (nowMs - parsed.updatedAt > RECOVERY_TTL_MS) {
      localStorage.removeItem(STORAGE_KEYS.activeGen);
      return null;
    }
    if (contentId && parsed.contentId !== contentId) {
      return null;
    }
    return {
      status: (parsed.status as GenerationStatus) ?? 'error',
      jobId: typeof parsed.jobId === 'string' ? parsed.jobId : null,
      contentId: parsed.contentId,
      task: parsed.task as GenerationTask,
      mode: parsed.mode === 'candidate' ? 'candidate' : 'replace',
      targetOriginal:
        typeof parsed.targetOriginal === 'string' ? parsed.targetOriginal : null,
      streamText: typeof parsed.streamText === 'string' ? parsed.streamText : '',
      suggestedTitle:
        typeof parsed.suggestedTitle === 'string' ? parsed.suggestedTitle : null,
      model: typeof parsed.model === 'string' ? parsed.model : null,
      keySlot:
        parsed.keySlot === 'sys' || typeof parsed.keySlot === 'number'
          ? parsed.keySlot
          : null,
      usedSystemFallback: Boolean(parsed.usedSystemFallback),
      errorMessage:
        typeof parsed.errorMessage === 'string' ? parsed.errorMessage : null,
      retryable: Boolean(parsed.retryable),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function clearGenerationRecovery(contentId?: string): void {
  if (recoverySaveTimer) {
    clearTimeout(recoverySaveTimer);
    recoverySaveTimer = null;
  }
  try {
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (contentId) {
      const existing = readGenerationRecovery(contentId);
      if (!existing) {
        return;
      }
    }
    localStorage.removeItem(STORAGE_KEYS.activeGen);
  } catch {
    // Ignore
  }
}

function clearStallWatchdog(): void {
  if (stallTimer) {
    clearTimeout(stallTimer);
    stallTimer = null;
  }
}

function resetStallWatchdog(controller: AbortController): void {
  clearStallWatchdog();
  stallTimer = setTimeout(() => {
    if (
      controller.signal.aborted ||
      (state.status !== 'connecting' && state.status !== 'streaming')
    ) {
      return;
    }
    if (state.jobId) {
      void recoverActiveJob(state.jobId);
      if (
        !controller.signal.aborted &&
        (state.status === 'connecting' || state.status === 'streaming')
      ) {
        resetStallWatchdog(controller);
      }
    }
  }, STREAM_STALL_MS);
}

export function isGenerationBusy(): boolean {
  return state.status === 'connecting' || state.status === 'streaming';
}

export function notifySystemFallbackIfNeeded(
  jobId: string | null,
  usedSystemFallback: boolean
): void {
  if (!usedSystemFallback) {
    return;
  }
  const key = jobId ?? 'active';
  if (systemNoticeShownForJob.has(key)) {
    return;
  }
  systemNoticeShownForJob.add(key);
  const msg =
    'Key cá nhân đã hết hạn mức hoặc lỗi — đang tạm dùng Key hệ thống.';
  for (const listener of fallbackListeners) {
    listener(msg);
  }
}

async function acquireWakeLock(): Promise<void> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      navigator.wakeLock &&
      !wakeLockSentinel
    ) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    }
  } catch {
    // Wake Lock can fail on low-battery or unsupported browsers; ignore safely
  }
}

async function releaseWakeLock(): Promise<void> {
  try {
    if (wakeLockSentinel) {
      const current = wakeLockSentinel;
      wakeLockSentinel = null;
      await current.release();
    }
  } catch {
    wakeLockSentinel = null;
  }
}

function attachVisibilityListener(): void {
  if (lifecycleAttached || typeof document === 'undefined') {
    return;
  }
  lifecycleAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveGenerationRecovery(state);
      return;
    }
    if (state.status === 'connecting' || state.status === 'streaming') {
      void acquireWakeLock();
      if (state.jobId) {
        void recoverActiveJob(state.jobId);
      }
    }
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      saveGenerationRecovery(state);
    });
  }
}

export async function recoverActiveJob(jobId: string): Promise<void> {
  try {
    const job = await fetchServerJobStatus(jobId);
    if (state.jobId !== jobId) {
      return;
    }
    if (job.status === 'done') {
      clearStallWatchdog();
      activeAbortController?.abort();
      activeAbortController = null;
      await releaseWakeLock();
      notifySystemFallbackIfNeeded(job.id, job.usedSystemFallback);
      const nextText = job.result || job.partialText || state.streamText;
      setState({
        status: 'done',
        streamText: nextText,
        model: job.model ?? state.model,
        keySlot: job.keySlot ?? state.keySlot,
        usedSystemFallback: job.usedSystemFallback,
        errorMessage: null,
        retryable: false,
      });
      saveGenerationRecovery(state);
    } else if (job.status === 'error' || job.status === 'interrupted') {
      clearStallWatchdog();
      activeAbortController?.abort();
      activeAbortController = null;
      await releaseWakeLock();
      const preserved =
        job.partialText.length >= state.streamText.length
          ? job.partialText
          : state.streamText;
      setState({
        status: 'error',
        streamText: preserved,
        model: job.model ?? state.model,
        keySlot: job.keySlot ?? state.keySlot,
        errorMessage:
          job.errorMessage ?? 'Quá trình tạo văn bản bị gián đoạn.',
        retryable: job.retryable,
      });
      saveGenerationRecovery(state);
    } else if (job.status === 'running') {
      const preserved =
        job.partialText.length > state.streamText.length
          ? job.partialText
          : state.streamText;
      if (preserved !== state.streamText || job.model !== state.model) {
        setState({
          status: preserved.length > 0 ? 'streaming' : state.status,
          streamText: preserved,
          model: job.model ?? state.model,
          keySlot: job.keySlot ?? state.keySlot,
        });
        scheduleRecoverySave();
      }
    }
  } catch {
    // Keep existing stream/partial state intact if status poll fails transiently
  }
}

export async function restoreGenerationRecovery(
  contentId?: string
): Promise<boolean> {
  if (isGenerationBusy()) {
    return false;
  }
  const saved = readGenerationRecovery(contentId);
  if (!saved) {
    return false;
  }
  if (state.jobId && state.jobId === saved.jobId && state.status !== 'idle') {
    return false;
  }
  // Ignore empty idle/cancelled records
  if (!saved.jobId && saved.streamText.trim().length === 0) {
    clearGenerationRecovery(saved.contentId);
    return false;
  }

  setState({
    status: saved.status,
    jobId: saved.jobId,
    contentId: saved.contentId,
    task: saved.task,
    mode: saved.mode,
    targetOriginal: saved.targetOriginal,
    streamText: saved.streamText,
    suggestedTitle: saved.suggestedTitle,
    model: saved.model,
    keySlot: saved.keySlot,
    usedSystemFallback: saved.usedSystemFallback,
    errorMessage:
      saved.status === 'connecting' || saved.status === 'streaming'
        ? 'Đang khôi phục phiên tạo trước đó từ máy chủ…'
        : saved.errorMessage,
    retryable: saved.retryable,
    lastRequest: null,
  });

  if (
    saved.jobId &&
    (saved.status === 'connecting' || saved.status === 'streaming')
  ) {
    await recoverActiveJob(saved.jobId);
    // If server no longer has the running job, downgrade gracefully while preserving partial text
    if (state.status === 'connecting' || state.status === 'streaming') {
      setState({
        status: 'error',
        errorMessage:
          saved.streamText.trim().length > 0
            ? 'Kết nối phiên tạo trước đã gián đoạn. Phần nội dung đã tạo được giữ lại tại đây.'
            : 'Phiên tạo trước không còn phản hồi. Bạn có thể tạo lại.',
        retryable: true,
      });
      saveGenerationRecovery(state);
    }
  }
  return true;
}

export function subscribeGeneration(listener: Listener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeSystemFallbackNotice(
  listener: SystemFallbackListener
): () => void {
  fallbackListeners.add(listener);
  return () => {
    fallbackListeners.delete(listener);
  };
}

export function useGenerationState(): GenerationState {
  const [snapshot, setSnapshot] = useState<GenerationState>(() => ({ ...state }));
  useEffect(() => {
    return subscribeGeneration(setSnapshot);
  }, []);
  return snapshot;
}

export function clearGenerationResult(contentId?: string): void {
  if (contentId && state.contentId !== contentId) {
    return;
  }
  if (state.status === 'connecting' || state.status === 'streaming') {
    return;
  }
  clearGenerationRecovery(contentId ?? state.contentId ?? undefined);
  setState({ ...INITIAL_STATE });
}

export async function stopGeneration(): Promise<void> {
  const activeJobId = state.jobId;
  clearStallWatchdog();
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  await releaseWakeLock();

  if (state.status === 'connecting' || state.status === 'streaming') {
    setState({
      status: 'cancelled',
      errorMessage:
        state.streamText.trim().length > 0
          ? 'Đã dừng tạo nội dung. Phần chữ đã tạo vẫn được giữ nguyên.'
          : 'Đã dừng tạo nội dung.',
      retryable: true,
    });
    saveGenerationRecovery(state);
  }

  if (activeJobId) {
    try {
      await cancelServerJob(activeJobId);
    } catch {
      // Ignore cancel error if job already finished
    }
  }
}

export async function startTextGeneration(
  request: StartGenerationRequest,
  options: { preservePartialUntilFirstByte?: boolean } = {}
): Promise<void> {
  attachVisibilityListener();

  clearStallWatchdog();
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  const controller = new AbortController();
  activeAbortController = controller;
  const preservePartial = Boolean(options.preservePartialUntilFirstByte);
  let clearedOldPartial = !preservePartial;

  setState({
    status: 'connecting',
    jobId: null,
    contentId: request.contentId,
    task: request.task,
    mode: request.mode,
    targetOriginal: request.target ?? null,
    streamText: preservePartial ? state.streamText : '',
    suggestedTitle: null,
    model: null,
    keySlot: null,
    usedSystemFallback: false,
    errorMessage: null,
    retryable: false,
    lastRequest: request,
  });

  await acquireWakeLock();
  resetStallWatchdog(controller);

  try {
    const headers = await buildApiHeaders({ json: true, includeKeys: true });
    const response = await fetch('/api/text/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contentId: request.contentId,
        task: request.task,
        title: request.title,
        idea: request.idea,
        genreId: request.genreId,
        styleId: request.styleId,
        outline: request.outline,
        currentText: request.currentText,
        note: request.note,
        target: request.target,
        profile: request.profile,
        glossary: request.glossary,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const errMsg =
        typeof errData.error === 'string'
          ? errData.error
          : `Không thể bắt đầu tạo văn bản (${response.status}).`;
      recordError('api', String(response.status), errMsg);
      setState({
        status: 'error',
        errorMessage: errMsg,
        retryable: response.status >= 500 || response.status === 429,
      });
      saveGenerationRecovery(state);
      return;
    }

    if (!response.body) {
      throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
    }

    setState({ status: 'streaming' });

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      resetStallWatchdog(controller);
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const rawLine = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (rawLine) {
          handleNdjsonLine(rawLine, () => {
            if (!clearedOldPartial) {
              clearedOldPartial = true;
              return '';
            }
            return state.streamText;
          });
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = buffer.trim();
    if (tail) {
      handleNdjsonLine(tail, () => {
        if (!clearedOldPartial) {
          clearedOldPartial = true;
          return '';
        }
        return state.streamText;
      });
    }

    if (
      state.status === 'streaming' ||
      state.status === 'connecting'
    ) {
      if (state.jobId) {
        await recoverActiveJob(state.jobId);
      }
      if (state.status === 'streaming' || state.status === 'connecting') {
        setState({
          status: 'error',
          errorMessage:
            state.streamText.trim().length > 0
              ? 'Kết nối bị ngắt giữa chừng. Phần chữ đã tạo vẫn được giữ lại.'
              : 'Kết nối luồng dữ liệu bị ngắt đột ngột.',
          retryable: true,
        });
        saveGenerationRecovery(state);
      }
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return;
    }
    const msg =
      error instanceof Error
        ? error.message
        : 'Kết nối tới máy chủ bị gián đoạn.';
    recordError('stream', 'CLIENT_STREAM', msg);

    if (state.jobId) {
      await recoverActiveJob(state.jobId);
      if (state.status === 'done' || state.status === 'error') {
        return;
      }
    }

    setState({
      status: 'error',
      errorMessage:
        state.streamText.trim().length > 0
          ? `${msg} Phần chữ đã tạo vẫn được giữ lại.`
          : `${msg} Bạn có thể bấm Thử lại.`,
      retryable: true,
    });
    saveGenerationRecovery(state);
  } finally {
    clearStallWatchdog();
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
    await releaseWakeLock();
  }
}

function handleNdjsonLine(
  rawLine: string,
  getBaseTextForDelta: () => string
): void {
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawLine) as Record<string, unknown>;
  } catch {
    return;
  }

  const type = event.type;
  if (type === 'ping') {
    return;
  }

  if (type === 'meta') {
    const jobId = typeof event.jobId === 'string' ? event.jobId : state.jobId;
    const model = typeof event.model === 'string' ? event.model : state.model;
    const keySlot =
      event.keySlot === 'sys' || typeof event.keySlot === 'number'
        ? event.keySlot
        : state.keySlot;
    const usedSystemFallback = Boolean(event.usedSystemFallback);

    notifySystemFallbackIfNeeded(jobId, usedSystemFallback);
    setState({
      jobId,
      model,
      keySlot,
      usedSystemFallback,
    });
    saveGenerationRecovery(state);
    return;
  }

  if (type === 'delta') {
    const chunk = typeof event.text === 'string' ? event.text : '';
    if (!chunk) {
      return;
    }
    const baseText = getBaseTextForDelta();
    setState({
      status: 'streaming',
      streamText: baseText + chunk,
    });
    scheduleRecoverySave();
    return;
  }

  if (type === 'done') {
    const fullText =
      typeof event.fullText === 'string' ? event.fullText : state.streamText;
    const jobId = typeof event.jobId === 'string' ? event.jobId : state.jobId;
    const model = typeof event.model === 'string' ? event.model : state.model;
    const keySlot =
      event.keySlot === 'sys' || typeof event.keySlot === 'number'
        ? event.keySlot
        : state.keySlot;
    const usedSystemFallback = Boolean(event.usedSystemFallback);
    const suggestedTitle =
      typeof event.suggestedTitle === 'string' ? event.suggestedTitle : null;

    notifySystemFallbackIfNeeded(jobId, usedSystemFallback);
    setState({
      status: 'done',
      jobId,
      streamText: fullText,
      suggestedTitle,
      model,
      keySlot,
      usedSystemFallback,
      errorMessage: null,
      retryable: false,
    });
    saveGenerationRecovery(state);
    return;
  }

  if (type === 'error') {
    const message =
      typeof event.message === 'string'
        ? event.message
        : 'Không thể hoàn tất tạo văn bản.';
    const retryable = Boolean(event.retryable);
    const model = typeof event.model === 'string' ? event.model : state.model;
    const keySlot =
      event.keySlot === 'sys' || typeof event.keySlot === 'number'
        ? event.keySlot
        : state.keySlot;
    const serverPartial =
      typeof event.partialText === 'string' ? event.partialText : '';
    const bestPartial =
      serverPartial.length > state.streamText.length
        ? serverPartial
        : state.streamText;

    recordError('gemini', String(event.code ?? 'STREAM_ERROR'), message);
    setState({
      status: 'error',
      streamText: bestPartial,
      model,
      keySlot,
      errorMessage: message,
      retryable,
    });
    saveGenerationRecovery(state);
  }
}

export async function retryLastGeneration(): Promise<void> {
  if (!state.lastRequest) {
    return;
  }
  await startTextGeneration(state.lastRequest, {
    preservePartialUntilFirstByte: state.streamText.length > 0,
  });
}
