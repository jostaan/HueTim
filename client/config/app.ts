export const APP_NAME = 'Tòa soạn HUỆ TÍM';
export const FOOTER_TEXT =
  'Phát triển bởi Trg. Trần Mạnh Tân - Zalo: 0979.787.175 - Email: jostaan@gmail.com';

export const ARTICLE_FONT_SIZES = [16, 17, 19, 21] as const;
export type ArticleFontSize = (typeof ARTICLE_FONT_SIZES)[number];
export const DEFAULT_ARTICLE_FONT_SIZE: ArticleFontSize = 17;

export const MAX_PERSONAL_KEYS = 5;
export const MAX_KEY_LABEL_LENGTH = 20;
export const ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT = true;

export const AUTOSAVE_DEBOUNCE_MS = 2500;
export const LIST_PAGE_SIZE = 30;
export const MAX_ERROR_LOG_ENTRIES = 50;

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

export const AUDIO_MP3_KBPS = 48;
export const AUDIO_SAMPLE_RATE = 24_000;
export const AUDIO_PART_BYTES = 700_000;
export const AUDIO_CLOUD_MAX_MB = 600;
export const AUDIO_CLOUD_MAX_BYTES = AUDIO_CLOUD_MAX_MB * 1024 * 1024;
export const AUDIO_PARTIAL_TTL_DAYS = 7;
export const AUDIO_LOCAL_CACHE = true;
export const AUDIO_LOCAL_MAX_MB = 200;
export const AUDIO_LOCAL_MAX_BYTES = AUDIO_LOCAL_MAX_MB * 1024 * 1024;
export const BASE_SPEED = 1.05;
export const JINGLE_ON_EACH_TRACK = true;

export const STORAGE_KEYS = {
  keys: 'huetim_keys_v1',
  fontSize: 'huetim_article_font_px',
  errorLog: 'huetim_error_log_v1',
  draftPrefix: 'draft:',
  castPrefix: 'cast:',
  ttsUsage: 'huetim_tts_usage_v1',
  activeGen: 'huetim_active_gen_v1',
} as const;

export const CHIP_PALETTE = [
  { bg: '#E4EFE6', text: '#1B241E', name: 'Xanh lá nhạt' },
  { bg: '#FDF3DF', text: '#8A5200', name: 'Cam đất nhạt' },
  { bg: '#E8F0F2', text: '#20404A', name: 'Xanh sương' },
] as const;

export function getChipColors(colorIndex: number): { bg: string; text: string } {
  const safeIndex = Math.abs(Math.floor(colorIndex)) % CHIP_PALETTE.length;
  return CHIP_PALETTE[safeIndex];
}
