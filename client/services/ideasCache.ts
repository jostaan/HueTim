import { useEffect, useState } from 'react';
import {
  normalizeIdeaTitleKey,
  type IdeaCatalogItem,
  type IdeaGroupItem,
} from '../../shared/ideas.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import { fetchIdeasMeta } from './api.ts';
import {
  clearGenerationResult,
  isGenerationBusy,
} from './generationStore.ts';
import { saveLocalDraft } from './localDraft.ts';
import {
  generateNewContentId,
  listUserIdeas,
  type ContentDoc,
} from './store.ts';

export interface IdeasCatalogSnapshot {
  uid: string | null;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  groups: IdeaGroupItem[];
  staticIdeas: IdeaCatalogItem[];
  userIdeas: IdeaCatalogItem[];
}

const INITIAL_CATALOG: IdeasCatalogSnapshot = {
  uid: null,
  loading: false,
  loaded: false,
  error: null,
  groups: [],
  staticIdeas: [],
  userIdeas: [],
};

let catalogState: IdeasCatalogSnapshot = { ...INITIAL_CATALOG };
const listeners = new Set<(snap: IdeasCatalogSnapshot) => void>();
let activeLoadPromise: Promise<void> | null = null;
let activeLoadUid: string | null = null;

function emitCatalog(): void {
  const snapshot = { ...catalogState };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function setCatalogState(patch: Partial<IdeasCatalogSnapshot>): void {
  catalogState = { ...catalogState, ...patch };
  emitCatalog();
}

export function resetIdeasCatalogForUid(uid: string | null): void {
  if (catalogState.uid === uid) {
    return;
  }
  activeLoadPromise = null;
  activeLoadUid = null;
  catalogState = { ...INITIAL_CATALOG, uid };
  emitCatalog();
}

export async function ensureIdeasCatalogLoaded(
  uid: string,
  force = false
): Promise<IdeasCatalogSnapshot> {
  if (!uid) {
    return catalogState;
  }
  if (catalogState.uid !== uid) {
    resetIdeasCatalogForUid(uid);
  }
  if (!force && catalogState.loaded) {
    return catalogState;
  }
  if (activeLoadPromise && activeLoadUid === uid) {
    await activeLoadPromise;
    return catalogState;
  }

  activeLoadUid = uid;
  setCatalogState({ uid, loading: true, error: null });

  activeLoadPromise = (async () => {
    try {
      const [meta, userItems] = await Promise.all([
        fetchIdeasMeta(),
        listUserIdeas(uid, 200),
      ]);
      if (catalogState.uid !== uid) {
        return;
      }
      setCatalogState({
        uid,
        loading: false,
        loaded: true,
        error: null,
        groups: meta.groups,
        staticIdeas: meta.items.map((item) => ({ ...item, source: 'static' })),
        userIdeas: userItems,
      });
    } catch (err) {
      if (catalogState.uid !== uid) {
        return;
      }
      setCatalogState({
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : 'Không tải được kho ý tưởng.',
      });
    } finally {
      if (activeLoadUid === uid) {
        activeLoadPromise = null;
        activeLoadUid = null;
      }
    }
  })();

  await activeLoadPromise;
  return catalogState;
}

export function addUserIdeasToCatalogCache(
  items: readonly IdeaCatalogItem[]
): void {
  if (items.length === 0) {
    return;
  }
  const existingMap = new Map<string, IdeaCatalogItem>();
  for (const item of items) {
    existingMap.set(item.id, item);
  }
  for (const existing of catalogState.userIdeas) {
    if (!existingMap.has(existing.id)) {
      existingMap.set(existing.id, existing);
    }
  }
  setCatalogState({
    userIdeas: Array.from(existingMap.values()),
  });
}

export function removeUserIdeaFromCatalogCache(ideaId: string): void {
  setCatalogState({
    userIdeas: catalogState.userIdeas.filter((item) => item.id !== ideaId),
  });
}

export function getCachedUserIdeaTitles(): string[] {
  return catalogState.userIdeas.map((item) => item.title);
}

export function getCachedUserIdeaIds(): Set<string> {
  return new Set(catalogState.userIdeas.map((item) => item.id));
}

export function findCachedUserIdeaByTitle(
  title: string
): IdeaCatalogItem | undefined {
  const target = normalizeIdeaTitleKey(title);
  if (!target) {
    return undefined;
  }
  return catalogState.userIdeas.find(
    (item) => normalizeIdeaTitleKey(item.title) === target
  );
}

export function useIdeasCatalog(uid: string): IdeasCatalogSnapshot {
  const [snapshot, setSnapshot] = useState<IdeasCatalogSnapshot>(() => {
    if (catalogState.uid !== uid) {
      return { ...INITIAL_CATALOG, uid };
    }
    return { ...catalogState };
  });

  useEffect(() => {
    const listener = (next: IdeasCatalogSnapshot) => {
      setSnapshot(next);
    };
    listeners.add(listener);
    void ensureIdeasCatalogLoaded(uid);
    return () => {
      listeners.delete(listener);
    };
  }, [uid]);

  return snapshot;
}

export interface PrefilledIdeaInput {
  title: string;
  description?: string;
  mainMessage?: string;
  angle?: string;
  genreIds?: readonly string[];
}

export function composeIdeaDraftText(idea: PrefilledIdeaInput): string {
  const parts = [
    idea.description?.trim(),
    idea.mainMessage ? `Thông điệp: ${idea.mainMessage.trim()}` : '',
    idea.angle ? `Hướng triển khai: ${idea.angle.trim()}` : '',
  ].filter(Boolean);
  return normalizeNfc(parts.join('\n')).slice(0, 500);
}

const ACTIVE_WRITE_ID_KEY = 'huetim_active_write_id';

export function prepareNewWriteDraftFromIdea(
  idea: PrefilledIdeaInput,
  kind: 'article' | 'podcast' = 'article'
): {
  ok: boolean;
  reason?: string;
  contentId?: string;
} {
  if (isGenerationBusy()) {
    return {
      ok: false,
      reason: 'Đang có lượt tạo văn bản đang chạy. Hãy chờ xong hoặc dừng trước khi mở ý tưởng mới.',
    };
  }

  const contentId = generateNewContentId();
  const draftState = {
    kind,
    title: normalizeNfc(idea.title).slice(0, 300),
    idea: composeIdeaDraftText(idea),
    genreId: idea.genreIds?.[0] || 'bc1-tin',
    styleId: 'g1',
    stage: 'idea',
    outline: '',
    outlineCandidate: '',
    text: '',
    textCandidate: '',
  };

  saveLocalDraft(contentId, draftState);
  try {
    sessionStorage.setItem(ACTIVE_WRITE_ID_KEY, contentId);
    sessionStorage.removeItem('huetim_active_write_persisted');
    sessionStorage.removeItem('huetim_active_write_open_podcast');
  } catch {
    // Ignore storage quota errors
  }
  clearGenerationResult();
  return { ok: true, contentId };
}

export function prepareNewWriteDraftFromNews(
  news: { title: string; source: string },
  kind: 'article' | 'podcast' = 'article'
): {
  ok: boolean;
  reason?: string;
  contentId?: string;
} {
  if (isGenerationBusy()) {
    return {
      ok: false,
      reason: 'Đang có lượt tạo văn bản đang chạy. Hãy chờ xong hoặc dừng trước khi mở tin mới.',
    };
  }

  const contentId = generateNewContentId();
  const title = normalizeNfc(news.title).slice(0, 300);
  const sourceLine = normalizeNfc(
    `Gợi ý đề tài từ tin (${news.source}): ${news.title}`
  ).slice(0, 500);

  saveLocalDraft(contentId, {
    kind,
    title,
    idea: sourceLine,
    genreId: 'bc1-tin',
    styleId: 'g1',
    stage: 'idea',
    outline: '',
    outlineCandidate: '',
    text: '',
    textCandidate: '',
  });

  try {
    sessionStorage.setItem(ACTIVE_WRITE_ID_KEY, contentId);
    sessionStorage.removeItem('huetim_active_write_persisted');
    sessionStorage.removeItem('huetim_active_write_open_podcast');
  } catch {
    // Ignore storage quota errors
  }
  clearGenerationResult();
  return { ok: true, contentId };
}

export function openSavedContentInWriteTab(
  doc: ContentDoc,
  options: { openPodcastPanel?: boolean } = {}
): { ok: boolean; reason?: string } {
  if (isGenerationBusy()) {
    return {
      ok: false,
      reason: 'Đang có lượt tạo văn bản đang chạy. Hãy chờ xong hoặc dừng trước khi chuyển bài.',
    };
  }

  saveLocalDraft(doc.id, {
    kind: doc.kind,
    title: doc.title,
    idea: doc.idea,
    genreId: doc.genreId || 'bc1-tin',
    styleId: doc.styleId || 'g1',
    stage: doc.stage,
    outline: doc.outline,
    outlineCandidate: doc.outlineCandidate ?? '',
    text: doc.text,
    textCandidate: doc.textCandidate ?? '',
    textUpdatedAt: doc.textUpdatedAt ?? doc.updatedAt,
    podcast: doc.podcast ?? undefined,
  });

  try {
    sessionStorage.setItem(ACTIVE_WRITE_ID_KEY, doc.id);
    sessionStorage.setItem('huetim_active_write_persisted', doc.id);
    if (options.openPodcastPanel) {
      sessionStorage.setItem('huetim_active_write_open_podcast', doc.id);
    } else {
      sessionStorage.removeItem('huetim_active_write_open_podcast');
    }
  } catch {
    // Ignore storage quota errors
  }
  clearGenerationResult();
  return { ok: true };
}
