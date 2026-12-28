import { normalizeNfc } from './vi.ts';

export interface PronunciationEntry {
  term: string;
  spoken: string;
}

export const MAX_PRONUNCIATION_ENTRIES = 200;
export const MAX_PRONUNCIATION_TERM_CHARS = 100;
export const MAX_PRONUNCIATION_SPOKEN_CHARS = 200;

export function normalizePronunciationEntries(
  raw: unknown
): PronunciationEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Map<string, PronunciationEntry>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const rawTerm =
      typeof rec.term === 'string'
        ? rec.term
        : typeof rec.from === 'string'
          ? rec.from
          : '';
    const rawSpoken =
      typeof rec.spoken === 'string'
        ? rec.spoken
        : typeof rec.to === 'string'
          ? rec.to
          : '';

    const term = normalizeNfc(rawTerm)
      .trim()
      .slice(0, MAX_PRONUNCIATION_TERM_CHARS);
    const spoken = normalizeNfc(rawSpoken)
      .trim()
      .slice(0, MAX_PRONUNCIATION_SPOKEN_CHARS);

    if (!term || !spoken) {
      continue;
    }
    seen.set(term, { term, spoken });
    if (seen.size >= MAX_PRONUNCIATION_ENTRIES) {
      break;
    }
  }
  return Array.from(seen.values());
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x811c9dc5) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function computePronunciationHash(
  entries: readonly PronunciationEntry[]
): string {
  const normalized = normalizePronunciationEntries(entries).sort((a, b) =>
    a.term.localeCompare(b.term, 'vi')
  );
  const canonical = JSON.stringify(normalized);
  return fnv1aHex(canonical);
}
