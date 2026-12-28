import { ThinkingLevel } from '@google/genai';

export interface TextModelCandidate {
  model: string;
  thinkingLevel?: ThinkingLevel;
}

export type TextModelTier = 'flagship' | 'balanced' | 'lite';

export interface TextModelTierMeta {
  model: string;
  tier: TextModelTier;
  generation: number;
  score: number;
  paidOnly: boolean;
  label: string;
}

/**
 * Paid-only text models are explicitly excluded from default automatic
 * free/standard-tier selection unless the user opts in via paid key flow.
 */
export const PAID_ONLY_TEXT_MODELS = [
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
] as const;

export const TEXT_CHAIN: readonly TextModelCandidate[] = [
  { model: 'gemini-helium', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
  { model: 'gemini-3.8-flash' },
  { model: 'gemini-3.6-flash' },
  { model: 'gemini-3.5-flash-lite' },
] as const;

export const TEXT_MODEL_TIERS: readonly TextModelTierMeta[] = [
  {
    model: 'gemini-helium',
    tier: 'flagship',
    generation: 4,
    score: 430,
    paidOnly: false,
    label: 'Gemini Helium (mới & mạnh nhất)',
  },
  {
    model: 'gemini-4-hydrogen',
    tier: 'flagship',
    generation: 4,
    score: 415,
    paidOnly: false,
    label: 'Gemini 4 Hydrogen',
  },
  {
    model: 'gemini-3.8-flash',
    tier: 'balanced',
    generation: 3.8,
    score: 380,
    paidOnly: false,
    label: 'Gemini 3.8 Flash',
  },
  {
    model: 'gemini-3.6-flash',
    tier: 'balanced',
    generation: 3.6,
    score: 360,
    paidOnly: false,
    label: 'Gemini 3.6 Flash',
  },
  {
    model: 'gemini-3.5-flash-lite',
    tier: 'lite',
    generation: 3.5,
    score: 340,
    paidOnly: false,
    label: 'Gemini 3.5 Flash Lite',
  },
] as const;

export const TTS_CHAIN = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export const REQUIRED_GEMINI_MODELS = [
  ...TEXT_CHAIN.map((item) => item.model),
  ...TTS_CHAIN,
] as const;

export const ENABLE_GROUNDING = false;
export const ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT = true;
export const MAX_PERSONAL_KEYS = 5;

export const RETRY = {
  maxRetries: 2,
  delaysMs: [1200, 2500] as const,
  jitterMs: 300,
} as const;

export const COOLDOWN_5XX_MS = 120_000;
export const COOLDOWN_429_MS = 3_600_000;
export const COOLDOWN_MODEL_UNAVAILABLE_MS = 6 * 3_600_000;
export const MODEL_DISCOVERY_TTL_MS = 6 * 3_600_000;
export const MAX_ATTEMPTS_PER_REQUEST = 12;
export const MAX_TOTAL_MS = 90_000;

export const AUTOSAVE_DEBOUNCE_MS = 2500;
export const JOB_CHECKPOINT_MS = 10_000;
export const LIST_PAGE_SIZE = 30;
export const MAX_AI_HISTORY = 10;
export const DEFAULT_WORKFLOW_STATE = 'idea';
export const WORKFLOW_STATES = [
  'idea',
  'outline',
  'draft',
  'polished',
  'podcastReady',
] as const;
export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const MAX_OUTPUT_TOKENS = {
  outline: 2048,
  draft: 8192,
  section: 3072,
  script: 8192,
  suggest: 2048,
  recommend: 1024,
  workflow: 8192,
} as const;

export const TTS_FIRST_SEGMENT_CHARS = 900;
export const TTS_MAX_CHARS_PER_REQUEST = 3500;
export const TTS_TEXT_PART_MAX_CHARS = 1200;
export const AUDIO_MP3_KBPS = 48;
export const AUDIO_SAMPLE_RATE = 24_000;
export const AUDIO_PART_BYTES = 700_000;
export const AUDIO_CLOUD_MAX_MB = 600;
export const AUDIO_CLOUD_MAX_BYTES = AUDIO_CLOUD_MAX_MB * 1024 * 1024;
export const AUDIO_PARTIAL_TTL_DAYS = 7;
export const TTS_PAUSE_TAGS = false;
