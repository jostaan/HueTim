import {
  MAX_AI_HISTORY,
  type AiHistoryEntry,
  type WorkflowState,
} from '../../shared/content.ts';
import type { PronunciationEntry } from '../../shared/pronunciation.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import {
  buildApiHeaders,
  cancelServerJob,
  fetchServerJobStatus,
} from './api.ts';
import { recordError } from './errorLog.ts';
import { notifySystemFallbackIfNeeded } from './generationStore.ts';
import type { GlossaryItem, UserProfile } from './store.ts';

export type WorkflowStepId = 'outline' | 'draft' | 'polish' | 'metadata';

export interface WorkflowLengthOption {
  id: 'short' | 'medium' | 'long';
  label: string;
  value: string;
  hint: string;
}

export const WORKFLOW_LENGTH_OPTIONS: readonly WorkflowLengthOption[] = [
  { id: 'short', label: 'Ngắn', value: 'ngắn (~400 từ)', hint: '~400 từ' },
  { id: 'medium', label: 'Vừa', value: 'vừa (~800 từ)', hint: '~800 từ' },
  { id: 'long', label: 'Dài', value: 'dài (~1.200 từ)', hint: '~1.200 từ' },
] as const;

export const WORKFLOW_STATE_META: Record<
  WorkflowState,
  { label: string; shortLabel: string; index: number }
> = {
  idea: { label: 'Ý tưởng', shortLabel: 'Ý tưởng', index: 0 },
  outline: { label: 'Dàn ý', shortLabel: 'Dàn ý', index: 1 },
  draft: { label: 'Bản thảo', shortLabel: 'Bản thảo', index: 2 },
  polished: { label: 'Chau chuốt', shortLabel: 'Chau chuốt', index: 3 },
  podcastReady: { label: 'Sẵn sàng Podcast', shortLabel: 'Sẵn sàng', index: 4 },
};

export const WORKFLOW_STEP_LABELS: Record<WorkflowStepId, string> = {
  outline: 'Phân tích & Lập dàn ý',
  draft: 'Viết bản thảo',
  polish: 'Tự phê bình & Chau chuốt',
  metadata: 'Trích metadata & Đề xuất Podcast',
};

export interface WorkflowOutlineData {
  suggestedTitle: string;
  nuclearSentence: string;
  sections: Array<{
    heading: string;
    purpose: string;
    keyPoints: string[];
    transition?: string;
  }>;
  safeFromHarmCheck?: {
    passed: boolean;
    note?: string;
  };
}

export interface WorkflowDraftData {
  title: string;
  lead: string;
  body: string;
  signOff?: string;
}

export interface WorkflowPolishData {
  critique: string[];
  polishedTitle: string;
  polishedText: string;
  changesMade: string[];
}

export interface WorkflowMetadataData {
  title: string;
  summary: string;
  tags: string[];
  podcastSuggestions: {
    format: 'monologue' | 'dialogue';
    suggestedVoice?: string;
    suggestedSegments: Array<{
      speaker: string;
      description: string;
    }>;
  };
}

export interface CreateWorkflowRequest {
  contentId: string;
  idea: string;
  title?: string;
  genreId: string;
  styleId: string;
  targetLength: string;
  profile?: Partial<UserProfile>;
  glossary?: Array<
    Pick<GlossaryItem, 'term' | 'definition' | 'usage' | 'source' | 'verified'>
  >;
  pronunciation?: PronunciationEntry[];
}

export interface WorkflowEventHandlers {
  onMeta?: (info: {
    jobId: string;
    contentId: string;
    workflowState: WorkflowState;
  }) => void;
  onCandidate?: (info: {
    model: string;
    keySlot: number | 'sys';
    usedSystemFallback: boolean;
  }) => void;
  onStepStart?: (info: {
    step: WorkflowStepId;
    stepIndex: number;
    totalSteps: number;
    workflowState: WorkflowState;
  }) => void;
  onStepComplete?: (info: {
    step: WorkflowStepId;
    stepIndex: number;
    totalSteps: number;
    workflowState: WorkflowState;
    data: unknown;
    aiHistory: AiHistoryEntry[];
    model?: string;
    keySlot?: number | 'sys';
  }) => void;
  onDone?: (info: {
    jobId: string;
    contentId: string;
    workflowState: WorkflowState;
    fullText: string;
    title: string;
    summary: string;
    tags: string[];
    podcastSuggestions?: WorkflowMetadataData['podcastSuggestions'];
    aiHistory: AiHistoryEntry[];
    model?: string;
    keySlot?: number | 'sys';
    usedSystemFallback: boolean;
  }) => void;
  onError?: (info: {
    code?: string;
    message: string;
    retryable: boolean;
    aiHistory?: AiHistoryEntry[];
  }) => void;
}

export function normalizeAiHistory(raw: unknown): AiHistoryEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const clean: AiHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const textHash = typeof rec.textHash === 'string' ? rec.textHash.slice(0, 128) : '';
    const step = typeof rec.step === 'string' ? rec.step.slice(0, 64) : '';
    const timestamp =
      typeof rec.timestamp === 'number' || typeof rec.timestamp === 'string'
        ? rec.timestamp
        : Date.now();
    if (textHash && step) {
      clean.push({ textHash, step, timestamp });
    }
  }
  return clean.slice(-MAX_AI_HISTORY);
}

export function formatOutlineDataToMarkdown(outline: WorkflowOutlineData): string {
  const lines: string[] = [
    `# Tiêu đề đề xuất: ${normalizeNfc(outline.suggestedTitle)}`,
    `**Câu hạt nhân:** ${normalizeNfc(outline.nuclearSentence)}`,
    '',
    '## Dàn ý chi tiết:',
  ];
  for (let i = 0; i < outline.sections.length; i += 1) {
    const s = outline.sections[i];
    lines.push(`### ${i + 1}. ${normalizeNfc(s.heading)}`);
    lines.push(`- *Chức năng:* ${normalizeNfc(s.purpose)}`);
    for (const pt of s.keyPoints) {
      lines.push(`  - ${normalizeNfc(pt)}`);
    }
    if (s.transition) {
      lines.push(`- *Cầu nối:* ${normalizeNfc(s.transition)}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export function formatDraftDataToMarkdown(draft: WorkflowDraftData): string {
  return normalizeNfc(
    [
      draft.title ? `# ${draft.title}` : '',
      draft.lead ? `*${draft.lead}*` : '',
      draft.body,
      draft.signOff ? `\n${draft.signOff}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  );
}

export function parseWorkflowNdjsonLine(
  rawLine: string
): Record<string, unknown> | null {
  const trimmed = rawLine.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function runCreateWorkflowStream(
  request: CreateWorkflowRequest,
  handlers: WorkflowEventHandlers,
  signal: AbortSignal
): Promise<{ jobId: string | null }> {
  let jobId: string | null = null;
  let receivedTerminalEvent = false;

  const dispatchEvent = (event: Record<string, unknown>) => {
    const type = event.type;
    if (type === 'ping') {
      return;
    }

    if (type === 'meta') {
      if (typeof event.jobId === 'string') {
        jobId = event.jobId;
      }
      handlers.onMeta?.({
        jobId: jobId ?? '',
        contentId:
          typeof event.contentId === 'string'
            ? event.contentId
            : request.contentId,
        workflowState: isWorkflowState(event.workflowState)
          ? event.workflowState
          : 'idea',
      });
      return;
    }

    if (type === 'candidate') {
      const usedSystemFallback = Boolean(event.usedSystemFallback);
      const model = typeof event.model === 'string' ? event.model : '';
      const keySlot =
        event.keySlot === 'sys' || typeof event.keySlot === 'number'
          ? event.keySlot
          : 'sys';
      notifySystemFallbackIfNeeded(jobId, usedSystemFallback);
      handlers.onCandidate?.({ model, keySlot, usedSystemFallback });
      return;
    }

    if (type === 'step_start') {
      const step = event.step as WorkflowStepId;
      const stepIndex =
        typeof event.stepIndex === 'number' ? event.stepIndex : 1;
      const totalSteps =
        typeof event.totalSteps === 'number' ? event.totalSteps : 4;
      const workflowState = isWorkflowState(event.workflowState)
        ? event.workflowState
        : 'idea';
      handlers.onStepStart?.({ step, stepIndex, totalSteps, workflowState });
      return;
    }

    if (type === 'step_complete') {
      const step = event.step as WorkflowStepId;
      const stepIndex =
        typeof event.stepIndex === 'number' ? event.stepIndex : 1;
      const totalSteps =
        typeof event.totalSteps === 'number' ? event.totalSteps : 4;
      const workflowState = isWorkflowState(event.workflowState)
        ? event.workflowState
        : 'idea';
      handlers.onStepComplete?.({
        step,
        stepIndex,
        totalSteps,
        workflowState,
        data: event.data,
        aiHistory: normalizeAiHistory(event.aiHistory),
        model: typeof event.model === 'string' ? event.model : undefined,
        keySlot:
          event.keySlot === 'sys' || typeof event.keySlot === 'number'
            ? event.keySlot
            : undefined,
      });
      return;
    }

    if (type === 'done') {
      receivedTerminalEvent = true;
      const usedSystemFallback = Boolean(event.usedSystemFallback);
      notifySystemFallbackIfNeeded(jobId, usedSystemFallback);
      handlers.onDone?.({
        jobId: typeof event.jobId === 'string' ? event.jobId : (jobId ?? ''),
        contentId:
          typeof event.contentId === 'string'
            ? event.contentId
            : request.contentId,
        workflowState: isWorkflowState(event.workflowState)
          ? event.workflowState
          : 'podcastReady',
        fullText:
          typeof event.fullText === 'string' ? normalizeNfc(event.fullText) : '',
        title: typeof event.title === 'string' ? normalizeNfc(event.title) : '',
        summary:
          typeof event.summary === 'string' ? normalizeNfc(event.summary) : '',
        tags: Array.isArray(event.tags)
          ? event.tags.filter((t): t is string => typeof t === 'string')
          : [],
        podcastSuggestions: event.podcastSuggestions as
          | WorkflowMetadataData['podcastSuggestions']
          | undefined,
        aiHistory: normalizeAiHistory(event.aiHistory),
        model: typeof event.model === 'string' ? event.model : undefined,
        keySlot:
          event.keySlot === 'sys' || typeof event.keySlot === 'number'
            ? event.keySlot
            : undefined,
        usedSystemFallback,
      });
      return;
    }

    if (type === 'error') {
      receivedTerminalEvent = true;
      const message =
        typeof event.message === 'string'
          ? event.message
          : 'Không thể hoàn tất quy trình tạo bài viết.';
      recordError('gemini', String(event.code ?? 'WORKFLOW_ERROR'), message);
      handlers.onError?.({
        code: typeof event.code === 'string' ? event.code : undefined,
        message,
        retryable: Boolean(event.retryable),
        aiHistory: normalizeAiHistory(event.aiHistory),
      });
    }
  };

  try {
    const headers = await buildApiHeaders({ json: true, includeKeys: true });
    const response = await fetch('/api/workflow/create', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contentId: request.contentId,
        idea: normalizeNfc(request.idea).trim(),
        title: request.title ? normalizeNfc(request.title).trim() : undefined,
        genreId: request.genreId,
        styleId: request.styleId,
        targetLength: request.targetLength,
        profile: request.profile,
        glossary: request.glossary,
        pronunciation: request.pronunciation,
      }),
      signal,
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const message =
        typeof errData.error === 'string'
          ? errData.error
          : `Không thể bắt đầu quy trình tạo bài (${response.status}).`;
      recordError('api', String(response.status), message);
      handlers.onError?.({
        code: `HTTP_${response.status}`,
        message,
        retryable: response.status >= 500 || response.status === 429,
      });
      return { jobId };
    }

    if (!response.body) {
      throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
    }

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
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        const event = parseWorkflowNdjsonLine(line);
        if (event) {
          dispatchEvent(event);
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = parseWorkflowNdjsonLine(buffer);
    if (tail) {
      dispatchEvent(tail);
    }

    const recoverWorkflowFromServer = async (
      activeJobId: string
    ): Promise<boolean> => {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if (signal.aborted) {
          return false;
        }
        try {
          const job = await fetchServerJobStatus(activeJobId);
          if (job.status === 'done') {
            const meta = (job.metadata ?? {}) as Record<string, unknown>;
            const recoveredTitle =
              typeof meta.title === 'string' ? normalizeNfc(meta.title) : '';
            const recoveredSummary =
              typeof meta.summary === 'string' ? normalizeNfc(meta.summary) : '';
            const recoveredTags = Array.isArray(meta.tags)
              ? meta.tags.filter((t): t is string => typeof t === 'string')
              : [];
            handlers.onDone?.({
              jobId: job.id,
              contentId: job.contentId || request.contentId,
              workflowState: isWorkflowState(job.workflowState)
                ? job.workflowState
                : 'podcastReady',
              fullText: normalizeNfc(job.result || job.partialText || ''),
              title: recoveredTitle,
              summary: recoveredSummary,
              tags: recoveredTags,
              podcastSuggestions: meta.podcastSuggestions as
                | WorkflowMetadataData['podcastSuggestions']
                | undefined,
              aiHistory: normalizeAiHistory(job.aiHistory),
              model: job.model ?? undefined,
              keySlot: job.keySlot ?? undefined,
              usedSystemFallback: Boolean(job.usedSystemFallback),
            });
            return true;
          }
          if (job.status === 'error' || job.status === 'interrupted') {
            handlers.onError?.({
              code: job.errorCode ?? 'STREAM_INTERRUPTED',
              message:
                job.errorMessage ??
                'Kết nối luồng dữ liệu bị ngắt trước khi hoàn tất. Phần nội dung đã tạo vẫn được giữ lại.',
              retryable: job.retryable,
              aiHistory: normalizeAiHistory(job.aiHistory),
            });
            return true;
          }
          // Still running in the background on server — wait briefly and poll again
          await new Promise((resolve) => setTimeout(resolve, 2500));
        } catch {
          return false;
        }
      }
      return false;
    };

    if (!receivedTerminalEvent && !signal.aborted) {
      if (jobId) {
        const recovered = await recoverWorkflowFromServer(jobId);
        if (recovered) {
          return { jobId };
        }
      }
      handlers.onError?.({
        code: 'STREAM_INTERRUPTED',
        message: 'Kết nối luồng dữ liệu bị ngắt trước khi hoàn tất. Phần nội dung đã tạo vẫn được giữ lại.',
        retryable: true,
      });
    }
  } catch (error) {
    if (signal.aborted) {
      if (jobId) {
        void cancelServerJob(jobId).catch(() => {});
      }
      return { jobId };
    }
    const message =
      error instanceof Error
        ? error.message
        : 'Kết nối tới máy chủ bị gián đoạn.';
    recordError('stream', 'WORKFLOW_STREAM', message);
    if (jobId) {
      try {
        const job = await fetchServerJobStatus(jobId);
        if (job.status === 'done') {
          const meta = (job.metadata ?? {}) as Record<string, unknown>;
          handlers.onDone?.({
            jobId: job.id,
            contentId: job.contentId || request.contentId,
            workflowState: isWorkflowState(job.workflowState)
              ? job.workflowState
              : 'podcastReady',
            fullText: normalizeNfc(job.result || job.partialText || ''),
            title: typeof meta.title === 'string' ? normalizeNfc(meta.title) : '',
            summary:
              typeof meta.summary === 'string' ? normalizeNfc(meta.summary) : '',
            tags: Array.isArray(meta.tags)
              ? meta.tags.filter((t): t is string => typeof t === 'string')
              : [],
            podcastSuggestions: meta.podcastSuggestions as
              | WorkflowMetadataData['podcastSuggestions']
              | undefined,
            aiHistory: normalizeAiHistory(job.aiHistory),
            model: job.model ?? undefined,
            keySlot: job.keySlot ?? undefined,
            usedSystemFallback: Boolean(job.usedSystemFallback),
          });
          return { jobId };
        }
      } catch {
        // Fall through to friendly error below
      }
    }
    handlers.onError?.({
      code: 'CLIENT_STREAM',
      message: `${message} Phần nội dung đã tạo vẫn được giữ lại.`,
      retryable: true,
    });
  }

  return { jobId };
}

export interface TtsCallEstimate {
  calls: number;
  chars: number;
  words: number;
}

/**
 * Estimates Gemini TTS API calls needed for a draft using the same paragraph
 * packing thresholds as the server TTS pipeline (first segment 900 chars,
 * subsequent segments up to 3,500 chars).
 */
export function estimateTtsCalls(
  text: string,
  firstMax = 900,
  maxChars = 3500
): TtsCallEstimate {
  const cleaned = normalizeNfc(text)
    .replace(/\r\n?/g, '\n')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*|\*|__|_|`|~~/g, '')
    .trim();

  if (!cleaned) {
    return { calls: 0, chars: 0, words: 0 };
  }

  const words = cleaned.split(/\s+/).filter(Boolean).length;
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  let calls = 0;
  let currentLen = 0;

  const limitForCurrent = () => (calls === 0 ? firstMax : maxChars);

  const pushPiece = (len: number) => {
    if (len <= 0) {
      return;
    }
    let remaining = len;
    while (remaining > 0) {
      const limit = limitForCurrent();
      if (currentLen === 0) {
        if (remaining <= limit) {
          currentLen = remaining;
          remaining = 0;
        } else {
          calls += 1;
          remaining -= limit;
          currentLen = 0;
        }
      } else if (currentLen + 2 + remaining <= limit) {
        currentLen += 2 + remaining;
        remaining = 0;
      } else {
        calls += 1;
        currentLen = 0;
      }
    }
  };

  for (const para of paragraphs) {
    pushPiece(para.length);
  }
  if (currentLen > 0) {
    calls += 1;
  }

  return { calls: Math.max(1, calls), chars: cleaned.length, words };
}

/**
 * Estimates spoken Vietnamese Podcast duration in seconds from word count
 * (default ~145 words/minute for clear narration pace).
 */
export function estimatePodcastDurationSec(words: number, wpm = 145): number {
  if (!Number.isFinite(words) || words <= 0) {
    return 0;
  }
  const safeWpm = Math.max(80, wpm);
  return Math.max(1, Math.round((words / safeWpm) * 60));
}

export function formatEstimatedDurationVi(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) {
    return '0 giây';
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) {
    return `~${secs} giây`;
  }
  if (secs === 0) {
    return `~${mins} phút`;
  }
  return `~${mins} phút ${secs} giây`;
}

const STEP_ORDER: readonly WorkflowStepId[] = [
  'outline',
  'draft',
  'polish',
  'metadata',
];

export function getWorkflowProgressPercent(
  phase: 'input' | 'streaming' | 'review',
  completedSteps: readonly WorkflowStepId[],
  activeStep: WorkflowStepId | null,
  hasError = false
): number {
  if (phase === 'input') {
    return 0;
  }
  if (phase === 'review') {
    return 100;
  }
  const doneCount = STEP_ORDER.filter((id) => completedSteps.includes(id)).length;
  const base = doneCount * 25;
  if (doneCount >= 4) {
    return 100;
  }
  if (activeStep && !hasError && !completedSteps.includes(activeStep)) {
    return Math.min(95, base + 12);
  }
  return Math.min(100, base);
}

export function formatWorkflowErrorVi(
  rawMessage: string,
  code?: string
): string {
  const msg = normalizeNfc(rawMessage || '').trim();
  const upperCode = (code ?? '').toUpperCase();
  const lowerMsg = msg.toLowerCase();

  if (
    upperCode.includes('SAFE_FROM_HARM') ||
    lowerMsg.includes('safe from harm') ||
    lowerMsg.includes('bị chặn') ||
    lowerMsg.includes('safety')
  ) {
    return 'Nội dung chạm ngưỡng an toàn. Hãy chỉnh lại chi tiết nhạy cảm trong ý tưởng rồi thử lại.';
  }

  if (
    upperCode === 'HTTP_401' ||
    upperCode === 'API_KEY_INVALID' ||
    lowerMsg.includes('api_key_invalid') ||
    lowerMsg.includes('unauthorized') ||
    lowerMsg.includes('chưa đăng nhập')
  ) {
    return 'Phiên đăng nhập hoặc API key chưa hợp lệ. Hãy kiểm tra đăng nhập và key trong mục Cá nhân hóa.';
  }

  if (
    upperCode === 'NO_KEYS' ||
    lowerMsg.includes('no keys') ||
    lowerMsg.includes('chưa cấu hình')
  ) {
    return 'Chưa có key Gemini khả dụng. Hãy thêm key cá nhân hoặc bật dùng key hệ thống trong Cá nhân hóa.';
  }

  if (
    upperCode === 'HTTP_429' ||
    upperCode.includes('EXHAUSTED') ||
    lowerMsg.includes('429') ||
    lowerMsg.includes('hết hạn mức') ||
    lowerMsg.includes('resource_exhausted')
  ) {
    return 'Tất cả key Gemini hiện đang bận hoặc hết hạn mức. Vui lòng đợi ít phút hoặc bổ sung key từ project khác.';
  }

  if (
    upperCode === 'STREAM_INTERRUPTED' ||
    upperCode === 'CLIENT_STREAM' ||
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('network') ||
    lowerMsg.includes('bị ngắt')
  ) {
    return 'Kết nối mạng bị gián đoạn giữa chừng. Phần nội dung đã tạo vẫn được giữ lại — hãy bấm Thử lại.';
  }

  if (
    upperCode === 'PARSE_ERROR' ||
    lowerMsg.includes('json') ||
    lowerMsg.includes('schema')
  ) {
    return 'Phản hồi AI chưa đúng định dạng mong đợi. Hãy bấm Thử lại để tạo lại bước này.';
  }

  if (upperCode === 'HTTP_409' || lowerMsg.includes('đang chạy')) {
    return 'Bạn đang có một tác vụ AI khác đang chạy. Hãy đợi xong hoặc bấm Dừng rồi thử lại.';
  }

  return msg || 'Không thể hoàn tất yêu cầu AI. Vui lòng thử lại sau ít phút.';
}

function isWorkflowState(val: unknown): val is WorkflowState {
  return (
    val === 'idea' ||
    val === 'outline' ||
    val === 'draft' ||
    val === 'polished' ||
    val === 'podcastReady'
  );
}
