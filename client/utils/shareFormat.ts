import { normalizeNfc } from '../../shared/vi.ts';
import type { ContentDoc, UserProfile } from '../services/store.ts';
import { buildSafeMp3Filename } from '../services/segmentedPlayer.ts';

export interface PosterTheme {
  bg: string;
  text: string;
  accent: string;
  isDark: boolean;
  label: string;
}

// 7 rotating poster themes: 4 dark w/ white text, 3 light w/ ink text (#1F1535)
export const POSTER_THEMES: readonly PosterTheme[] = [
  { bg: '#622599', text: '#FFFFFF', accent: '#FCD116', isDark: true, label: 'Tím Huệ' },
  { bg: '#0054A0', text: '#FFFFFF', accent: '#FCD116', isDark: true, label: 'Xanh dương' },
  { bg: '#2E7527', text: '#FFFFFF', accent: '#FCD116', isDark: true, label: 'Xanh lá đậm' },
  { bg: '#C42F1C', text: '#FFFFFF', accent: '#FCD116', isDark: true, label: 'Đỏ đậm' },
  { bg: '#AABA0A', text: '#1F1535', accent: '#622599', isDark: false, label: 'Ô liu' },
  { bg: '#3399FF', text: '#1F1535', accent: '#1F1535', isDark: false, label: 'Xanh sáng' },
  { bg: '#FF8EC7', text: '#1F1535', accent: '#622599', isDark: false, label: 'Hồng nhạt' },
] as const;

export function getGenrePosterTheme(
  genreId: string,
  genreIdsOrdered: readonly string[] = []
): PosterTheme {
  const idx = genreIdsOrdered.indexOf(genreId);
  if (idx >= 0) {
    return POSTER_THEMES[idx % POSTER_THEMES.length];
  }
  let hash = 0;
  for (let i = 0; i < genreId.length; i += 1) {
    hash = (hash * 31 + genreId.charCodeAt(i)) >>> 0;
  }
  return POSTER_THEMES[hash % POSTER_THEMES.length];
}

export function markdownToPlainText(markdown: string): string {
  const raw = normalizeNfc(markdown || '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const cleanedLines = lines.map((line) => {
    let s = line;
    // Strip ATX headings (#, ##, ...)
    s = s.replace(/^\s{0,3}#{1,6}\s+/, '');
    // Strip blockquotes
    s = s.replace(/^\s*>\s?/, '');
    // Convert unordered bullets to clean Vietnamese bullet
    s = s.replace(/^\s*[-*+]\s+/, '• ');
    // Strip horizontal rules
    if (/^\s*([-*_])\1{2,}\s*$/.test(s)) {
      return '';
    }
    // Images: ![alt](url) -> alt
    s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');
    // Links: [text](url) -> text
    s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    // Inline code
    s = s.replace(/`([^`]+)`/g, '$1');
    // Bold/italic markers
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
    s = s.replace(/__([^_]+)__/g, '$1');
    s = s.replace(/\*([^*]+)\*/g, '$1');
    s = s.replace(/(^|\s)_([^_]+)_(\s|$)/g, '$1$2$3');
    s = s.replace(/~~([^~]+)~~/g, '$1');
    return s.trimEnd();
  });

  // Collapse 3+ newlines into double newline to preserve paragraph breaks
  return normalizeNfc(
    cleanedLines
      .join('\n')
      .replace(/```[^\n]*\n?/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

export function formatSignatureLine(profile?: Partial<UserProfile> | null): string {
  const pen = profile?.penName?.trim() ?? '';
  const unit = profile?.unit?.trim() ?? '';
  if (pen && unit) {
    return `— ${pen} (${unit})`;
  }
  if (pen) {
    return `— ${pen}`;
  }
  if (unit) {
    return `— ${unit}`;
  }
  return '';
}

export function buildSocialSharePlainText(
  title: string,
  markdownBody: string,
  profile?: Partial<UserProfile> | null
): string {
  const cleanTitle = markdownToPlainText(title);
  const cleanBody = markdownToPlainText(markdownBody);
  const sig = formatSignatureLine(profile);

  const parts = [cleanTitle, cleanBody, sig].filter(Boolean);
  return normalizeNfc(parts.join('\n\n'));
}

export function buildYoutubeManualDescription(
  doc: Pick<ContentDoc, 'title' | 'idea' | 'text'>,
  profile?: Partial<UserProfile> | null
): string {
  const cleanTitle = markdownToPlainText(doc.title || 'Podcast Tòa soạn HUỆ TÍM');
  const cleanBody = markdownToPlainText(doc.text || doc.idea || '');
  const excerpt =
    cleanBody.length > 350 ? `${cleanBody.slice(0, 347).trim()}…` : cleanBody;
  const sig = formatSignatureLine(profile);
  const lines = [
    cleanTitle,
    excerpt,
    sig ? `Thực hiện: ${sig.replace(/^—\s*/, '')}` : '',
    'Tòa soạn HUỆ TÍM — Hướng đạo Việt Nam',
  ].filter(Boolean);
  return normalizeNfc(lines.join('\n\n'));
}

export function estimateTtsSegmentsCount(text: string): number {
  const trimmed = normalizeNfc(text || '').trim();
  if (!trimmed) return 0;
  if (trimmed.length <= 900) return 1;
  return 1 + Math.ceil((trimmed.length - 900) / 3500);
}

export function formatBytesVi(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export interface WebShareDeps {
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
  writeClipboard: (text: string) => Promise<void>;
}

export type ShareOutcome =
  | { method: 'web-share-file' }
  | { method: 'web-share-text' }
  | { method: 'clipboard' }
  | { method: 'cancelled' };

export async function performSmartShare(
  input: {
    title: string;
    plainText: string;
    mp3Bytes?: Uint8Array | null;
  },
  deps: WebShareDeps
): Promise<ShareOutcome> {
  const title = normalizeNfc(input.title || 'Tòa soạn HUỆ TÍM');
  const text = normalizeNfc(input.plainText || title);

  if (input.mp3Bytes && input.mp3Bytes.byteLength > 0 && deps.share && deps.canShare && typeof File !== 'undefined') {
    const copy = new Uint8Array(input.mp3Bytes.byteLength);
    copy.set(input.mp3Bytes);
    const mp3File = new File([copy.buffer], buildSafeMp3Filename(title), {
      type: 'audio/mpeg',
    });
    const fileData: ShareData = {
      title,
      text: title,
      files: [mp3File],
    };
    try {
      if (deps.canShare(fileData)) {
        await deps.share(fileData);
        return { method: 'web-share-file' };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'cancelled' };
      }
      // Fall through to text share or clipboard
    }
  }

  if (deps.share) {
    try {
      await deps.share({ title, text });
      return { method: 'web-share-text' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'cancelled' };
      }
      // Fall through to clipboard
    }
  }

  await deps.writeClipboard(text);
  return { method: 'clipboard' };
}
