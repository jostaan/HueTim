import { normalizeNfc, stripVietnameseAccents } from './vi.ts';
import type { AiHistoryEntry, WorkflowState } from './content.ts';

export type { AiHistoryEntry, WorkflowState } from './content.ts';

export interface IdeaGroupItem {
  id: string;
  name: string;
  order: number;
  colorIndex: 0 | 1 | 2;
}

export interface IdeaCatalogItem {
  id: string;
  groupId: string;
  title: string;
  description: string;
  mainMessage: string;
  audience: string;
  genreIds: readonly string[];
  angle: string;
  source?: 'static' | 'ai' | 'user';
  topic?: string;
  workflowState?: WorkflowState;
  aiHistory?: AiHistoryEntry[];
  createdAt?: string;
}

export interface SuggestedIdeaItem {
  title: string;
  description: string;
  mainMessage: string;
  audience: string;
  genreIds: string[];
  groupId: string;
  angle: string;
}

export function normalizeIdeaTitleKey(title: string): string {
  const noAccents = stripVietnameseAccents(normalizeNfc(title));
  return noAccents
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeIdeaTitle(title: string): Set<string> {
  const normalized = normalizeIdeaTitleKey(title);
  if (!normalized) {
    return new Set();
  }
  return new Set(normalized.split(' ').filter(Boolean));
}

export function selectQuickSampleIdeas<T extends IdeaCatalogItem>(options: {
  genreId: string;
  userIdeas: readonly T[];
  staticIdeas: readonly T[];
  genreGroupByGenreId?: ReadonlyMap<string, string>;
  limit?: number;
}): T[] {
  const limit = Math.max(1, options.limit ?? 6);
  const selectedGroupId = options.genreGroupByGenreId?.get(options.genreId);

  const orderedUserIdeas = [...options.userIdeas].sort((a, b) => {
    const aMs = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
    const bMs = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
    return bMs - aMs;
  });

  const combined: T[] = [...orderedUserIdeas, ...options.staticIdeas];
  const seenKeys = new Set<string>();
  const exactGenreMatches: T[] = [];
  const sameGenreGroupMatches: T[] = [];

  for (const item of combined) {
    const titleKey = normalizeIdeaTitleKey(item.title);
    if (!titleKey || seenKeys.has(titleKey)) {
      continue;
    }
    if (item.genreIds.includes(options.genreId)) {
      seenKeys.add(titleKey);
      exactGenreMatches.push(item);
      if (exactGenreMatches.length >= limit) {
        return exactGenreMatches;
      }
      continue;
    }
    if (
      selectedGroupId &&
      options.genreGroupByGenreId &&
      item.genreIds.some(
        (gid) => options.genreGroupByGenreId?.get(gid) === selectedGroupId
      )
    ) {
      sameGenreGroupMatches.push(item);
    }
  }

  const results = [...exactGenreMatches];
  for (const item of sameGenreGroupMatches) {
    if (results.length >= limit) {
      break;
    }
    const titleKey = normalizeIdeaTitleKey(item.title);
    if (!titleKey || seenKeys.has(titleKey)) {
      continue;
    }
    seenKeys.add(titleKey);
    results.push(item);
  }

  if (results.length < limit) {
    for (const item of combined) {
      if (results.length >= limit) {
        break;
      }
      const titleKey = normalizeIdeaTitleKey(item.title);
      if (!titleKey || seenKeys.has(titleKey)) {
        continue;
      }
      seenKeys.add(titleKey);
      results.push(item);
    }
  }

  return results.slice(0, limit);
}
