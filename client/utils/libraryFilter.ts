import type { ContentDoc, ContentKind } from '../services/store.ts';
import { compareVi, normalizeForSearch } from './vi.ts';

export type LibraryKindFilter = 'all' | ContentKind;
export type LibrarySortOrder = 'newest' | 'genre';

export interface LibraryFilterOptions {
  kindFilter: LibraryKindFilter;
  genreFilter: string; // 'all' or genreId
  sortBy: LibrarySortOrder;
  searchQuery: string;
  genreNameMap: ReadonlyMap<string, string>;
  styleNameMap?: ReadonlyMap<string, string>;
}

function getUpdatedMs(item: Pick<ContentDoc, 'updatedAt' | 'createdAt'>): number {
  const iso = item.updatedAt || item.createdAt || '';
  const ms = iso ? Date.parse(iso) : 0;
  return Number.isFinite(ms) ? ms : 0;
}

export function isContentAudioStale(
  item: Pick<ContentDoc, 'textUpdatedAt' | 'podcast'>
): boolean {
  if (!item.podcast?.audioId || !item.podcast.audioTextAt || !item.textUpdatedAt) {
    return false;
  }
  const textMs = Date.parse(item.textUpdatedAt);
  const audioTextMs = Date.parse(item.podcast.audioTextAt);
  if (!Number.isFinite(textMs) || !Number.isFinite(audioTextMs)) {
    return false;
  }
  return textMs - audioTextMs > 1500;
}

export function filterAndSortLibraryItems(
  items: readonly ContentDoc[],
  options: LibraryFilterOptions
): ContentDoc[] {
  const q = normalizeForSearch(options.searchQuery);

  const filtered = items.filter((item) => {
    if (options.kindFilter !== 'all' && item.kind !== options.kindFilter) {
      return false;
    }
    if (options.genreFilter !== 'all' && item.genreId !== options.genreFilter) {
      return false;
    }
    if (!q) {
      return true;
    }
    const genreName = options.genreNameMap.get(item.genreId) ?? '';
    const styleName = options.styleNameMap?.get(item.styleId) ?? '';
    const haystack = normalizeForSearch(
      `${item.title} ${item.idea} ${item.text.slice(0, 600)} ${genreName} ${styleName}`
    );
    return haystack.includes(q);
  });

  const sorted = [...filtered];
  if (options.sortBy === 'genre') {
    sorted.sort((a, b) => {
      const ga = options.genreNameMap.get(a.genreId) ?? a.genreId;
      const gb = options.genreNameMap.get(b.genreId) ?? b.genreId;
      const cmp = compareVi(ga, gb);
      if (cmp !== 0) return cmp;
      return getUpdatedMs(b) - getUpdatedMs(a);
    });
  } else {
    sorted.sort((a, b) => getUpdatedMs(b) - getUpdatedMs(a));
  }

  return sorted;
}

export interface PlaylistTrackCandidate {
  doc: ContentDoc;
  hasCompleteAudio: boolean;
}

export function buildPlaylistCandidates(
  visibleItems: readonly ContentDoc[],
  readyAudioIds: ReadonlySet<string>
): PlaylistTrackCandidate[] {
  return visibleItems
    .filter((item) => item.kind === 'podcast' || Boolean(item.podcast?.audioId) || item.text.trim().length > 0)
    .map((doc) => ({
      doc,
      hasCompleteAudio: Boolean(doc.podcast?.audioId && readyAudioIds.has(doc.podcast.audioId)),
    }));
}

export function findNextPlayableIndex(
  candidates: readonly PlaylistTrackCandidate[],
  fromIndex: number,
  direction: 1 | -1
): number | null {
  let idx = fromIndex + direction;
  while (idx >= 0 && idx < candidates.length) {
    if (candidates[idx].hasCompleteAudio) {
      return idx;
    }
    idx += direction;
  }
  return null;
}
