import { useEffect, useState } from 'react';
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
  glossary?: Array<Pick<GlossaryItem, 'term' | 'definition' | 'usage' | 'source' | 'verified'>>;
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

type Listener = (state: GenerationState) => void;
type SystemFallbackListener = (message: string) => void;

let state: GenerationState = { ...INITIAL_STATE };
const listeners = new Set<Listener>();
const fallbackListeners = new Set<SystemFallbackListener>();
let activeAbortController: AbortController | null = null;
let wakeLockSentinel: WakeLockSentinel | null = null;
let systemNoticeShownForJob = new Set<string>();
let lifecycleAttached = false;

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
    if (document.visibilityState !== 'visible') {
      return;
    }
    if (state.status === 'connecting' || state.status === 'streaming') {
      void acquireWakeLock();
      if (state.jobId) {
        void recoverActiveJob(state.jobId);
      }
    }
  });
}

async function recoverActiveJob(jobId: string): Promise<void> {
  try {
    const job = await fetchServerJobStatus(jobId);
    if (state.jobId !== jobId) {
      return;
    }
    if (job.status === 'done') {
      activeAbortController?.abort();
      activeAbortController = null;
      await releaseWakeLock();
      notifySystemFallbackIfNeeded(job.id, job.usedSystemFallback);
      setState({
        status: 'done',
        streamText: job.result || job.partialText || state.streamText,
        model: job.model ?? state.model,
        keySlot: job.keySlot ?? state.keySlot,
        usedSystemFallback: job.usedSystemFallback,
        errorMessage: null,
        retryable: false,
      });
    } else if (job.status === 'error' || job.status === 'interrupted') {
      activeAbortController?.abort();
      activeAbortController = null;
      await releaseWakeLock();
      setState({
        status: 'error',
        streamText: job.partialText || state.streamText,
        model: job.model ?? state.model,
        keySlot: job.keySlot ?? state.keySlot,
        errorMessage:
          job.errorMessage ?? 'Quá trình tạo văn bản bị gián đoạn.',
        retryable: job.retryable,
      });
    } else if (job.status === 'running' && job.partialText.length > state.streamText.length) {
      setState({
        streamText: job.partialText,
        model: job.model ?? state.model,
        keySlot: job.keySlot ?? state.keySlot,
      });
    }
  } catch {
    // Keep existing stream running if status poll fails transiently
  }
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
  setState({ ...INITIAL_STATE });
}

export async function stopGeneration(): Promise<void> {
  const activeJobId = state.jobId;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  await releaseWakeLock();

  if (state.status === 'connecting' || state.status === 'streaming') {
    setState({
      status: 'cancelled',
      errorMessage: 'Đã dừng tạo nội dung.',
      retryable: true,
    });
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
      } else {
        setState({
          status: 'error',
          errorMessage: 'Kết nối luồng dữ liệu bị ngắt đột ngột.',
          retryable: true,
        });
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
      errorMessage: `${msg} Bạn có thể bấm Thử lại.`,
      retryable: true,
    });
  } finally {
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
    recordError('gemini', String(event.code ?? 'STREAM_ERROR'), message);
    setState({
      status: 'error',
      model,
      keySlot,
      errorMessage: message,
      retryable,
    });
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
