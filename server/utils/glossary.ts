import { compareVi, normalizeForSearch } from '../../shared/vi.ts';

export interface GlossaryEntry {
  id?: string;
  term: string;
  definition: string;
  usage?: string;
  source?: string;
  verified: boolean;
}

function extractMatchCandidates(term: string): string[] {
  const candidates: string[] = [];
  const mainPart = term.replace(/\([^)]*\)/g, ' ').trim();
  if (mainPart) {
    for (const sub of mainPart.split('/')) {
      const normalized = normalizeForSearch(sub);
      if (normalized.length >= 2) {
        candidates.push(normalized);
      }
    }
  }
  const fullNormalized = normalizeForSearch(term);
  if (fullNormalized.length >= 2) {
    candidates.push(fullNormalized);
  }
  return Array.from(new Set(candidates));
}

export function matchGlossary<T extends GlossaryEntry>(
  text: string,
  glossary: readonly T[],
  limit = 30
): T[] {
  const normalizedText = normalizeForSearch(text);
  if (!normalizedText || glossary.length === 0 || limit <= 0) {
    return [];
  }

  const matched: T[] = [];
  for (const entry of glossary) {
    const candidates = extractMatchCandidates(entry.term);
    const isHit = candidates.some((candidate) => normalizedText.includes(candidate));
    if (isHit) {
      matched.push(entry);
    }
  }

  matched.sort((a, b) => compareVi(a.term, b.term));
  return matched.slice(0, limit);
}
