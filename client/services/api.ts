import type {
  IdeaCatalogItem,
  IdeaGroupItem,
  SuggestedIdeaItem,
} from '../../shared/ideas.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import { recordError } from './errorLog.ts';
import { auth } from './firebase.ts';
import {
  encodePersonalKeysHeader,
  loadKeyStore,
} from './keyStore.ts';

export interface GenreMetaItem {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  colorIndex: number;
  purpose?: string;
  lengthGuide?: string;
}

export interface StyleMetaItem {
  id: string;
  code: string;
  name: string;
  colorIndex: number;
  soul?: string;
}

export interface GlossarySeedItem {
  term: string;
  definition: string;
  usage: string;
  source: string;
  verified: boolean;
}

export interface KeyCheckResponse {
  ok: boolean;
  status: 'valid' | 'invalid' | 'quota' | 'error';
  slotIndex: number;
  model?: string;
  totalTokens?: number;
  message: string;
}

export interface HealthResponse {
  ok: boolean;
  hasSystemKey: boolean;
  allowlistCount: number;
  allowlistSeeded: boolean;
  firestoreAdminStatus: string;
  models: Array<{ id: string; available: boolean }>;
  modelsCheckError: string | null;
}

export interface ServerJobResponse {
  id: string;
  contentId: string;
  task: 'outline' | 'draft' | 'section' | 'script' | 'workflow';
  status: 'running' | 'done' | 'error' | 'interrupted' | 'cancelled';
  partialText: string;
  result: string;
  model: string | null;
  keySlot: number | 'sys' | null;
  usedSystemFallback: boolean;
  workflowState?: string | null;
  step?: string | null;
  metadata?: Record<string, unknown> | null;
  aiHistory?: unknown[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryable: boolean;
  updatedAt: number;
}

export interface IdeasMetaResponse {
  groups: IdeaGroupItem[];
  items: IdeaCatalogItem[];
}

export interface SuggestIdeasPayload {
  topic: string;
  exclude?: string[];
  userIdeaTitles?: string[];
  profile?: { audience?: string; unit?: string };
  glossary?: Array<{
    term: string;
    definition: string;
    usage?: string;
    verified?: boolean;
  }>;
}

export type SuggestIdeasApiResult =
  | {
      ok: true;
      topic: string;
      ideas: SuggestedIdeaItem[];
      droppedDuplicates: number;
      model: string;
      keySlot: number | 'sys';
      usedSystemFallback: boolean;
    }
  | {
      ok: false;
      code: string;
      error: string;
      retryable: boolean;
      model?: string | null;
      keySlot?: number | 'sys' | null;
    };

let cachedGenres: GenreMetaItem[] | null = null;
let cachedStyles: StyleMetaItem[] | null = null;
let cachedIdeasMeta: IdeasMetaResponse | null = null;

export async function buildApiHeaders(options: {
  json?: boolean;
  includeKeys?: boolean;
} = {}): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Bạn chưa đăng nhập.');
  }

  const token = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  if (options.json) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.includeKeys) {
    const keyState = loadKeyStore();
    if (keyState.slots.length > 0) {
      headers['X-Gemini-Keys'] = encodePersonalKeysHeader(keyState.slots);
    }
    headers['X-Allow-System-Key'] = String(keyState.allowSystemFallback);
  }

  return headers;
}

async function apiFetch<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    includeKeys?: boolean;
  } = {}
): Promise<T> {
  const headers = await buildApiHeaders({
    json: options.body !== undefined,
    includeKeys: options.includeKeys,
  });

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok) {
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : typeof data.message === 'string'
          ? data.message
          : `Lỗi máy chủ (${response.status}).`;
    recordError('api', String(response.status), `${url}: ${errMsg}`);
    throw new Error(errMsg);
  }

  return data as T;
}

export async function fetchGenresMeta(): Promise<GenreMetaItem[]> {
  if (cachedGenres) {
    return cachedGenres;
  }
  const res = await apiFetch<{ items: GenreMetaItem[] }>('/api/meta/genres');
  cachedGenres = res.items;
  return cachedGenres;
}

export async function fetchStylesMeta(): Promise<StyleMetaItem[]> {
  if (cachedStyles) {
    return cachedStyles;
  }
  const res = await apiFetch<{ items: StyleMetaItem[] }>('/api/meta/styles');
  cachedStyles = res.items;
  return cachedStyles;
}

export async function fetchGlossarySeed(): Promise<GlossarySeedItem[]> {
  const res = await apiFetch<{ items: GlossarySeedItem[] }>(
    '/api/meta/glossary-seed'
  );
  return res.items;
}

export async function checkPersonalKeySlot(
  slotIndex: number
): Promise<KeyCheckResponse> {
  return apiFetch<KeyCheckResponse>('/api/key/check', {
    method: 'POST',
    body: { slotIndex },
    includeKeys: true,
  });
}

export async function fetchHealthStatus(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/api/health');
}

export async function fetchServerJobStatus(
  jobId: string
): Promise<ServerJobResponse> {
  return apiFetch<ServerJobResponse>(`/api/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelServerJob(jobId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    body: {},
  });
}

export async function fetchIdeasMeta(): Promise<IdeasMetaResponse> {
  if (cachedIdeasMeta) {
    return cachedIdeasMeta;
  }
  const res = await apiFetch<IdeasMetaResponse>('/api/meta/ideas');
  cachedIdeasMeta = res;
  return res;
}

export interface TrendingFeedItem {
  id: string;
  title: string;
  link: string;
  publishedAt: string;
  excerpt: string;
  sourceName: string;
}

export interface TrendingFeedResponse {
  ok: boolean;
  src: 'hdvn' | 'scout';
  sourceName: string;
  feedUrl: string | null;
  fetchedAt: string;
  cached: boolean;
  items: TrendingFeedItem[];
  note?: string;
}

export async function fetchTrendingFeed(
  src: 'hdvn' | 'scout',
  forceRefresh = false
): Promise<TrendingFeedResponse> {
  const qs = forceRefresh ? `src=${src}&refresh=1` : `src=${src}`;
  return apiFetch<TrendingFeedResponse>(`/api/feed?${qs}`);
}

export async function suggestIdeas(
  payload: SuggestIdeasPayload,
  signal?: AbortSignal
): Promise<SuggestIdeasApiResult> {
  const headers = await buildApiHeaders({
    json: true,
    includeKeys: true,
  });

  const response = await fetch('/api/ideas/suggest', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok || data.ok === false) {
    const code = typeof data.code === 'string' ? data.code : String(response.status);
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : typeof data.message === 'string'
          ? data.message
          : `Lỗi máy chủ (${response.status}).`;
    recordError('gemini', code, `/api/ideas/suggest: ${errMsg}`);
    return {
      ok: false,
      code,
      error: errMsg,
      retryable: Boolean(data.retryable ?? true),
      model: typeof data.model === 'string' ? data.model : null,
      keySlot:
        data.keySlot === 'sys' || typeof data.keySlot === 'number'
          ? data.keySlot
          : null,
    };
  }

  return data as unknown as SuggestIdeasApiResult;
}

export type TtsVoiceMode = 'default' | 'alternate';

export interface TtsVoiceItem {
  id: string;
  label: string;
  description: string;
  region: 'Sài Gòn' | 'Huế' | 'Miền Bắc';
  prebuiltVoice: string;
  voiceName: string;
  suggestedVoices?: string[];
  pitchTimbre?: string;
  cadenceControlVi?: string;
  inlineTagGuideVi?: string;
  allowExpressiveTags?: boolean;
  evidenceNoteVi?: string;
  voiceDesignPrompt?: string;
  deliveryStylePrompt?: string;
  defaultModeLabel?: string | null;
  alternateDeliveryStyle?: {
    id: 'alternate';
    label: string;
    stylePrompt: string;
  } | null;
  verificationLabel: 'CHƯA NGHE';
  styleVersion: string;
}

export interface TtsVoicesResponse {
  defaultVoicePresetId: string;
  prebuiltVoices: string[];
  sampleText: string;
  voices: TtsVoiceItem[];
}

export interface TtsPlanResponse {
  ok: true;
  audioId: string;
  textHash: string;
  voicePresetId: string;
  voiceMode?: TtsVoiceMode;
  voiceName: string;
  styleVersion: string;
  rhythmId: string;
  rhythmLabel: string;
  pronunciationHash: string;
  spokenPreview: string;
  dialogueAnalysis?: {
    isMultiSpeaker: boolean;
    cast: Array<{
      speaker: string;
      cleanSpeaker: string;
      voicePresetId: string;
      voiceMode: 'default' | 'alternate';
      lineCount: number;
      wordCount: number;
    }>;
    turnsCount: number;
    unrecognizedNotes: string[];
  };
  segmentSpeakers?: Array<{
    speaker: string;
    voicePresetId: string;
    voiceMode: TtsVoiceMode;
    voiceName: string;
    charCount: number;
  }>;
  segments: number;
  segmentCharCounts: number[];
  totalSpokenChars: number;
  estimatedTotalBytes: number;
  estimatedDurationMs: number;
}

export interface TtsSegmentFetchResultOk {
  ok: true;
  audioId: string;
  textHash: string;
  segmentIndex: number;
  segmentsTotal: number;
  segmentChars: number;
  model: string;
  keySlot: number | 'sys';
  durationMs: number;
  usedSystemFallback: boolean;
  cacheHit: boolean;
  mp3Bytes: Uint8Array;
}

export interface TtsSegmentFetchResultErr {
  ok: false;
  code: string;
  error: string;
  retryable: boolean;
  lockedModel?: string | null;
  keySlot?: number | 'sys' | null;
  model?: string | null;
}

export type TtsSegmentFetchResult =
  | TtsSegmentFetchResultOk
  | TtsSegmentFetchResultErr;

let cachedTtsVoices: TtsVoicesResponse | null = null;

export async function fetchTtsVoices(): Promise<TtsVoicesResponse> {
  if (cachedTtsVoices) {
    return cachedTtsVoices;
  }
  const res = await apiFetch<TtsVoicesResponse>('/api/tts/voices');
  cachedTtsVoices = res;
  return res;
}

export async function planTtsAudio(payload: {
  contentId: string;
  voicePresetId?: string;
  voiceMode?: TtsVoiceMode;
  genreId?: string;
  voiceOverrides?: Record<string, string>;
  castOverrides?: Record<string, CastOverrideSetting>;
  text: string;
  pronunciation?: Array<{ term: string; spoken: string }>;
}): Promise<TtsPlanResponse> {
  return apiFetch<TtsPlanResponse>('/api/tts/plan', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchTtsVoiceSample(
  payload: {
    voicePresetId?: string;
    voiceMode?: TtsVoiceMode;
    voiceOverrides?: Record<string, string>;
    spokenText?: string;
  },
  signal?: AbortSignal
): Promise<TtsSegmentFetchResult> {
  const headers = await buildApiHeaders({
    json: true,
    includeKeys: true,
  });

  const response = await fetch('/api/tts/voice-sample', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const code =
      typeof data.code === 'string' ? data.code : String(response.status);
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : `Lỗi nghe thử giọng (${response.status}).`;
    recordError('gemini', code, `/api/tts/voice-sample: ${errMsg}`);
    return {
      ok: false,
      code,
      error: errMsg,
      retryable: Boolean(data.retryable ?? true),
      keySlot:
        data.keySlot === 'sys' || typeof data.keySlot === 'number'
          ? data.keySlot
          : null,
      model: typeof data.model === 'string' ? data.model : null,
    };
  }

  const buf = await response.arrayBuffer();
  const rawKeySlot = response.headers.get('X-Key-Slot') ?? 'sys';
  const keySlot: number | 'sys' =
    rawKeySlot === 'sys' ? 'sys' : Number(rawKeySlot) || 1;

  return {
    ok: true,
    audioId: response.headers.get('X-Audio-Id') ?? '',
    textHash: response.headers.get('X-Text-Hash') ?? '',
    segmentIndex: 0,
    segmentsTotal: 1,
    segmentChars: Number(response.headers.get('X-Segment-Chars') ?? 0),
    model: response.headers.get('X-Model') ?? '',
    keySlot,
    durationMs: Number(response.headers.get('X-Duration-Ms') ?? 0),
    usedSystemFallback:
      response.headers.get('X-Used-System-Fallback') === '1',
    cacheHit: response.headers.get('X-Cache-Hit') === '1',
    mp3Bytes: new Uint8Array(buf),
  };
}

export async function fetchTtsSegmentBinary(
  payload: {
    contentId: string;
    voicePresetId?: string;
    voiceMode?: TtsVoiceMode;
    genreId?: string;
    voiceOverrides?: Record<string, string>;
    castOverrides?: Record<string, CastOverrideSetting>;
    segmentIndex: number;
    text: string;
    lockedModel?: string;
    excludeModels?: string[];
    pronunciation?: Array<{ term: string; spoken: string }>;
  },
  signal?: AbortSignal
): Promise<TtsSegmentFetchResult> {
  const headers = await buildApiHeaders({
    json: true,
    includeKeys: true,
  });

  const response = await fetch('/api/tts/segment', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const code =
      typeof data.code === 'string' ? data.code : String(response.status);
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : `Lỗi tạo âm thanh (${response.status}).`;
    recordError('gemini', code, `/api/tts/segment: ${errMsg}`);
    return {
      ok: false,
      code,
      error: errMsg,
      retryable: Boolean(data.retryable ?? true),
      lockedModel:
        typeof data.lockedModel === 'string' ? data.lockedModel : null,
      keySlot:
        data.keySlot === 'sys' || typeof data.keySlot === 'number'
          ? data.keySlot
          : null,
      model: typeof data.model === 'string' ? data.model : null,
    };
  }

  const buf = await response.arrayBuffer();
  const rawKeySlot = response.headers.get('X-Key-Slot') ?? 'sys';
  const keySlot: number | 'sys' =
    rawKeySlot === 'sys' ? 'sys' : Number(rawKeySlot) || 1;

  return {
    ok: true,
    audioId: response.headers.get('X-Audio-Id') ?? '',
    textHash: response.headers.get('X-Text-Hash') ?? '',
    segmentIndex: Number(response.headers.get('X-Segment') ?? payload.segmentIndex),
    segmentsTotal: Number(response.headers.get('X-Segments-Total') ?? 1),
    segmentChars: Number(response.headers.get('X-Segment-Chars') ?? 0),
    model: response.headers.get('X-Model') ?? '',
    keySlot,
    durationMs: Number(response.headers.get('X-Duration-Ms') ?? 0),
    usedSystemFallback:
      response.headers.get('X-Used-System-Fallback') === '1',
    cacheHit: response.headers.get('X-Cache-Hit') === '1',
    mp3Bytes: new Uint8Array(buf),
  };
}

export interface CastVoiceRecommendationItem {
  speaker: string;
  voicePresetId: string;
  voiceLabel: string;
  voiceMode: TtsVoiceMode;
  voiceModeLabel: string | null;
  reasonVi: string;
}

export type RecommendVoiceApiResult =
  | {
      ok: true;
      recommendedVoiceId: string;
      recommendedVoiceLabel: string;
      recommendedVoiceMode: TtsVoiceMode;
      recommendedVoiceModeLabel: string | null;
      reasonVi: string;
      isMultiSpeaker: boolean;
      castRecommendations: CastVoiceRecommendationItem[];
      model: string;
      keySlot: number | 'sys';
      usedSystemFallback: boolean;
    }
  | {
      ok: false;
      code: string;
      error: string;
      retryable: boolean;
      model?: string | null;
      keySlot?: number | 'sys' | null;
    };

export async function recommendPodcastVoices(
  payload: {
    title?: string;
    genreId?: string;
    styleId?: string;
    text: string;
  },
  signal?: AbortSignal
): Promise<RecommendVoiceApiResult> {
  const headers = await buildApiHeaders({
    json: true,
    includeKeys: true,
  });

  const response = await fetch('/api/text/recommend-voice', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!response.ok || data.ok === false) {
    const code =
      typeof data.code === 'string' ? data.code : String(response.status);
    const errMsg =
      typeof data.error === 'string'
        ? data.error
        : typeof data.message === 'string'
          ? data.message
          : `Lỗi máy chủ (${response.status}).`;
    recordError('gemini', code, `/api/text/recommend-voice: ${errMsg}`);
    return {
      ok: false,
      code,
      error: errMsg,
      retryable: Boolean(data.retryable ?? true),
      model: typeof data.model === 'string' ? data.model : null,
      keySlot:
        data.keySlot === 'sys' || typeof data.keySlot === 'number'
          ? data.keySlot
          : null,
    };
  }

  return data as unknown as RecommendVoiceApiResult;
}

