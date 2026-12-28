import { useEffect, useState } from 'react';
import {
  normalizeIdeaTitleKey,
  type SuggestedIdeaItem,
} from '../../shared/ideas.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import { suggestIdeas, type SuggestIdeasPayload } from './api.ts';
import { notifySystemFallbackIfNeeded } from './generationStore.ts';
import {
  addUserIdeasToCatalogCache,
  ensureIdeasCatalogLoaded,
  findCachedUserIdeaByTitle,
  getCachedUserIdeaIds,
  getCachedUserIdeaTitles,
  removeUserIdeaFromCatalogCache,
} from './ideasCache.ts';
import {
  batchSaveUserIdeas,
  computeIdeaDocId,
  deleteUserIdea,
  EMPTY_PROFILE,
  getUserProfile,
  listGlossaryForPrompt,
  saveUserIdea,
} from './store.ts';

export const EXCLUDE_TITLES_CAP = 30;

export interface IdeaSuggestState {
  uid: string | null;
  topic: string;
  lastSuggestedTopic: string;
  loading: boolean;
  ideas: SuggestedIdeaItem[];
  droppedDuplicates: number;
  addedIdsByTitleKey: Record<string, string>;
  savingTitleKeys: Record<string, boolean>;
  batchSaving: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  model: string | null;
  keySlot: number | 'sys' | null;
  usedSystemFallback: boolean;
  excludeByTopic: Record<string, string[]>;
}

const INITIAL_SUGGEST_STATE: IdeaSuggestState = {
  uid: null,
  topic: '',
  lastSuggestedTopic: '',
  loading: false,
  ideas: [],
  droppedDuplicates: 0,
  addedIdsByTitleKey: {},
  savingTitleKeys: {},
  batchSaving: false,
  errorMessage: null,
  errorCode: null,
  model: null,
  keySlot: null,
  usedSystemFallback: false,
  excludeByTopic: {},
};

let suggestState: IdeaSuggestState = { ...INITIAL_SUGGEST_STATE };
const listeners = new Set<(state: IdeaSuggestState) => void>();
let activeAbortController: AbortController | null = null;

function emitSuggest(): void {
  const snapshot = { ...suggestState };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function setSuggestState(patch: Partial<IdeaSuggestState>): void {
  suggestState = { ...suggestState, ...patch };
  emitSuggest();
}

export function appendExcludeTitles(
  existing: readonly string[],
  incoming: readonly string[],
  cap = EXCLUDE_TITLES_CAP
): string[] {
  const seen = new Set<string>();
  const combined: string[] = [];

  for (const raw of [...existing, ...incoming]) {
    const clean = normalizeNfc(raw).trim();
    const key = normalizeIdeaTitleKey(clean);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    combined.push(clean);
  }

  return combined.length > cap ? combined.slice(combined.length - cap) : combined;
}

export function setSuggestTopic(topic: string): void {
  setSuggestState({ topic: normalizeNfc(topic) });
}

export function resetSuggestForUid(uid: string | null): void {
  if (suggestState.uid === uid) {
    return;
  }
  activeAbortController?.abort();
  activeAbortController = null;
  suggestState = { ...INITIAL_SUGGEST_STATE, uid };
  emitSuggest();
}

export async function runSuggestIdeas(
  uid: string,
  options: { isRetry?: boolean } = {}
): Promise<void> {
  if (suggestState.uid !== uid) {
    resetSuggestForUid(uid);
  }
  const cleanTopic = normalizeNfc(suggestState.topic).trim();
  if (!cleanTopic || suggestState.loading) {
    return;
  }

  const topicKey = normalizeIdeaTitleKey(cleanTopic);
  const previousExclude = options.isRetry
    ? suggestState.excludeByTopic[topicKey] ?? []
    : [];

  activeAbortController?.abort();
  const controller = new AbortController();
  activeAbortController = controller;

  setSuggestState({
    uid,
    loading: true,
    errorMessage: null,
    errorCode: null,
    droppedDuplicates: 0,
  });

  try {
    await ensureIdeasCatalogLoaded(uid);
    const [profile, glossary] = await Promise.all([
      getUserProfile(uid).catch(() => EMPTY_PROFILE),
      listGlossaryForPrompt(uid, 200).catch(() => []),
    ]);

    const payload: SuggestIdeasPayload = {
      topic: cleanTopic,
      exclude: previousExclude.slice(-EXCLUDE_TITLES_CAP),
      userIdeaTitles: getCachedUserIdeaTitles(),
      profile: {
        audience: profile.audience,
        unit: profile.unit,
      },
      glossary: glossary.map((g) => ({
        term: g.term,
        definition: g.definition,
        usage: g.usage,
        verified: g.verified,
      })),
    };

    const res = await suggestIdeas(payload, controller.signal);
    if (controller.signal.aborted) {
      return;
    }

    if (!res.ok) {
      setSuggestState({
        loading: false,
        errorMessage: res.error,
        errorCode: res.code,
        model: res.model ?? suggestState.model,
        keySlot: res.keySlot ?? suggestState.keySlot,
      });
      return;
    }

    notifySystemFallbackIfNeeded(
      `suggest_${Date.now()}`,
      res.usedSystemFallback
    );

    const addedIds: Record<string, string> = {};
    for (const item of res.ideas) {
      const key = normalizeIdeaTitleKey(item.title);
      const existing = findCachedUserIdeaByTitle(item.title);
      if (existing) {
        addedIds[key] = existing.id;
      }
    }

    const nextExcludeForTopic = appendExcludeTitles(
      suggestState.excludeByTopic[topicKey] ?? [],
      res.ideas.map((i) => i.title),
      EXCLUDE_TITLES_CAP
    );

    setSuggestState({
      loading: false,
      lastSuggestedTopic: cleanTopic,
      ideas: res.ideas,
      droppedDuplicates: res.droppedDuplicates,
      addedIdsByTitleKey: addedIds,
      errorMessage: null,
      errorCode: null,
      model: res.model,
      keySlot: res.keySlot,
      usedSystemFallback: res.usedSystemFallback,
      excludeByTopic: {
        ...suggestState.excludeByTopic,
        [topicKey]: nextExcludeForTopic,
      },
    });
  } catch (err) {
    if (controller.signal.aborted) {
      return;
    }
    setSuggestState({
      loading: false,
      errorMessage:
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ để gợi ý ý tưởng.',
      errorCode: 'NETWORK_ERROR',
    });
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}

export async function addSingleSuggestedIdea(
  uid: string,
  item: SuggestedIdeaItem
): Promise<{ ok: true; id: string; alreadyAdded: boolean } | { ok: false; error: string }> {
  const titleKey = normalizeIdeaTitleKey(item.title);
  if (!titleKey) {
    return { ok: false, error: 'Tiêu đề ý tưởng không hợp lệ.' };
  }

  if (suggestState.addedIdsByTitleKey[titleKey] || suggestState.savingTitleKeys[titleKey]) {
    return {
      ok: true,
      id: suggestState.addedIdsByTitleKey[titleKey] ?? '',
      alreadyAdded: true,
    };
  }

  const existing = findCachedUserIdeaByTitle(item.title);
  if (existing) {
    setSuggestState({
      addedIdsByTitleKey: {
        ...suggestState.addedIdsByTitleKey,
        [titleKey]: existing.id,
      },
    });
    return { ok: true, id: existing.id, alreadyAdded: true };
  }

  setSuggestState({
    savingTitleKeys: { ...suggestState.savingTitleKeys, [titleKey]: true },
  });

  try {
    const saved = await saveUserIdea(uid, {
      title: item.title,
      description: item.description,
      mainMessage: item.mainMessage,
      audience: item.audience,
      genreIds: item.genreIds,
      groupId: item.groupId,
      angle: item.angle,
      topic: suggestState.lastSuggestedTopic || suggestState.topic,
      source: 'ai',
    });

    addUserIdeasToCatalogCache([saved]);
    const nextSaving = { ...suggestState.savingTitleKeys };
    delete nextSaving[titleKey];

    setSuggestState({
      savingTitleKeys: nextSaving,
      addedIdsByTitleKey: {
        ...suggestState.addedIdsByTitleKey,
        [titleKey]: saved.id,
      },
    });
    return { ok: true, id: saved.id, alreadyAdded: false };
  } catch (err) {
    const nextSaving = { ...suggestState.savingTitleKeys };
    delete nextSaving[titleKey];
    setSuggestState({ savingTitleKeys: nextSaving });
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Không lưu được ý tưởng vào kho.',
    };
  }
}

export async function undoAddedSuggestedIdea(
  uid: string,
  ideaId: string,
  title: string
): Promise<void> {
  await deleteUserIdea(uid, ideaId);
  removeUserIdeaFromCatalogCache(ideaId);
  const titleKey = normalizeIdeaTitleKey(title);
  const nextAdded = { ...suggestState.addedIdsByTitleKey };
  delete nextAdded[titleKey];
  setSuggestState({ addedIdsByTitleKey: nextAdded });
}

export async function addAllRemainingSuggestedIdeas(
  uid: string
): Promise<{ ok: true; addedCount: number } | { ok: false; error: string }> {
  if (suggestState.batchSaving || suggestState.ideas.length === 0) {
    return { ok: true, addedCount: 0 };
  }

  const remaining = suggestState.ideas.filter((item) => {
    const key = normalizeIdeaTitleKey(item.title);
    return (
      !suggestState.addedIdsByTitleKey[key] &&
      !suggestState.savingTitleKeys[key] &&
      !findCachedUserIdeaByTitle(item.title)
    );
  });

  if (remaining.length === 0) {
    return { ok: true, addedCount: 0 };
  }

  setSuggestState({ batchSaving: true });
  try {
    const existingIds = getCachedUserIdeaIds();
    const created = await batchSaveUserIdeas(
      uid,
      remaining.map((item) => ({
        title: item.title,
        description: item.description,
        mainMessage: item.mainMessage,
        audience: item.audience,
        genreIds: item.genreIds,
        groupId: item.groupId,
        angle: item.angle,
        topic: suggestState.lastSuggestedTopic || suggestState.topic,
        source: 'ai' as const,
      })),
      existingIds
    );

    addUserIdeasToCatalogCache(created);
    const nextAdded = { ...suggestState.addedIdsByTitleKey };
    for (const saved of created) {
      nextAdded[normalizeIdeaTitleKey(saved.title)] = saved.id;
    }
    for (const item of suggestState.ideas) {
      const k = normalizeIdeaTitleKey(item.title);
      if (!nextAdded[k]) {
        nextAdded[k] = await computeIdeaDocId(item.title);
      }
    }

    setSuggestState({
      batchSaving: false,
      addedIdsByTitleKey: nextAdded,
    });
    return { ok: true, addedCount: created.length };
  } catch (err) {
    setSuggestState({ batchSaving: false });
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Không lưu được nhóm ý tưởng vào kho.',
    };
  }
}

export function useIdeaSuggestState(uid: string): IdeaSuggestState {
  const [snapshot, setSnapshot] = useState<IdeaSuggestState>(() => {
    if (suggestState.uid !== uid) {
      return { ...INITIAL_SUGGEST_STATE, uid };
    }
    return { ...suggestState };
  });

  useEffect(() => {
    const listener = (next: IdeaSuggestState) => {
      setSnapshot(next);
    };
    listeners.add(listener);
    if (suggestState.uid !== uid) {
      resetSuggestForUid(uid);
    } else {
      setSnapshot({ ...suggestState });
    }
    return () => {
      listeners.delete(listener);
    };
  }, [uid]);

  return snapshot;
}
