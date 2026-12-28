import {
  normalizeIdeaTitleKey,
  tokenizeIdeaTitle,
  type SuggestedIdeaItem,
} from '../../shared/ideas.ts';
import { normalizeNfc } from '../../shared/vi.ts';

export const IDEA_TITLE_JACCARD_THRESHOLD = 0.7;

export const SUGGESTED_IDEA_LIMITS = {
  count: 5,
  title: 90,
  description: 240,
  mainMessage: 160,
  audience: 80,
  angle: 200,
  minGenres: 1,
  maxGenres: 2,
} as const;

export interface TitleSignature {
  key: string;
  tokens: Set<string>;
}

export function buildTitleSignature(title: string): TitleSignature {
  return {
    key: normalizeIdeaTitleKey(title),
    tokens: tokenizeIdeaTitle(title),
  };
}

export function jaccardTokenSimilarity(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>
): number {
  if (a.size === 0 && b.size === 0) {
    return 1;
  }
  if (a.size === 0 || b.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) {
      intersection += 1;
    }
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function isDuplicateTitleSignature(
  candidate: TitleSignature,
  existingSignatures: readonly TitleSignature[],
  threshold = IDEA_TITLE_JACCARD_THRESHOLD
): boolean {
  if (!candidate.key) {
    return true;
  }
  for (const existing of existingSignatures) {
    if (!existing.key) {
      continue;
    }
    if (candidate.key === existing.key) {
      return true;
    }
    if (jaccardTokenSimilarity(candidate.tokens, existing.tokens) >= threshold) {
      return true;
    }
  }
  return false;
}

export function deduplicateSuggestedIdeas(
  candidates: readonly SuggestedIdeaItem[],
  sources: {
    staticTitles: readonly string[];
    userTitles?: readonly string[];
    excludeTitles?: readonly string[];
  }
): {
  kept: SuggestedIdeaItem[];
  droppedDuplicates: number;
} {
  const existingSignatures: TitleSignature[] = [
    ...sources.staticTitles,
    ...(sources.userTitles ?? []),
    ...(sources.excludeTitles ?? []),
  ]
    .map((title) => buildTitleSignature(title))
    .filter((sig) => sig.key.length > 0);

  const kept: SuggestedIdeaItem[] = [];
  let droppedDuplicates = 0;

  for (const item of candidates) {
    const sig = buildTitleSignature(item.title);
    if (isDuplicateTitleSignature(sig, existingSignatures)) {
      droppedDuplicates += 1;
      continue;
    }
    existingSignatures.push(sig);
    kept.push(item);
  }

  return { kept, droppedDuplicates };
}

function readCleanString(value: unknown): string {
  return typeof value === 'string' ? normalizeNfc(value).trim() : '';
}

export function validateSuggestedIdeasPayload(
  parsed: unknown,
  validGenreIds: ReadonlySet<string>,
  validGroupIds: ReadonlySet<string>
):
  | { ok: true; ideas: SuggestedIdeaItem[] }
  | { ok: false; code: 'parse_error'; message: string } {
  const parseError = {
    ok: false as const,
    code: 'parse_error' as const,
    message: 'Không đọc được gợi ý từ AI, thử lại.',
  };

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return parseError;
  }

  const rawIdeas = (parsed as Record<string, unknown>).ideas;
  if (!Array.isArray(rawIdeas) || rawIdeas.length !== SUGGESTED_IDEA_LIMITS.count) {
    return parseError;
  }

  const ideas: SuggestedIdeaItem[] = [];
  for (const raw of rawIdeas) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return parseError;
    }
    const rec = raw as Record<string, unknown>;
    const title = readCleanString(rec.title);
    const description = readCleanString(rec.description);
    const mainMessage = readCleanString(rec.mainMessage);
    const audience = readCleanString(rec.audience);
    const groupId = readCleanString(rec.groupId);
    const angle = readCleanString(rec.angle);

    if (
      !title ||
      title.length > SUGGESTED_IDEA_LIMITS.title ||
      !description ||
      description.length > SUGGESTED_IDEA_LIMITS.description ||
      !mainMessage ||
      mainMessage.length > SUGGESTED_IDEA_LIMITS.mainMessage ||
      !audience ||
      audience.length > SUGGESTED_IDEA_LIMITS.audience ||
      !angle ||
      angle.length > SUGGESTED_IDEA_LIMITS.angle ||
      !validGroupIds.has(groupId)
    ) {
      return parseError;
    }

    if (!Array.isArray(rec.genreIds)) {
      return parseError;
    }
    const cleanGenreIds = Array.from(
      new Set(rec.genreIds.map((item) => readCleanString(item)).filter(Boolean))
    );
    if (
      cleanGenreIds.length < SUGGESTED_IDEA_LIMITS.minGenres ||
      cleanGenreIds.length > SUGGESTED_IDEA_LIMITS.maxGenres ||
      cleanGenreIds.some((gid) => !validGenreIds.has(gid))
    ) {
      return parseError;
    }

    ideas.push({
      title,
      description,
      mainMessage,
      audience,
      genreIds: cleanGenreIds,
      groupId,
      angle,
    });
  }

  return { ok: true, ideas };
}
