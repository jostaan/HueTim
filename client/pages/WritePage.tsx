import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, Headphones, History, Lightbulb, Sparkles } from 'lucide-react';
import {
  selectQuickSampleIdeas,
  type IdeaCatalogItem,
} from '../../shared/ideas.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import { formatDateVi, normalizeNfc } from '../../shared/vi.ts';
import { AudioPlayerCard } from '../components/AudioPlayerCard.tsx';
import { DraftReview } from '../components/DraftReview.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Chip } from '../components/ui/Chip.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { LIST_PAGE_SIZE } from '../config/app.ts';
import {
  fetchGenresMeta,
  fetchStylesMeta,
  fetchTtsVoices,
  type GenreMetaItem,
  type StyleMetaItem,
  type TtsVoiceItem,
} from '../services/api.ts';
import {
  clearGenerationResult,
  retryLastGeneration,
  startTextGeneration,
  stopGeneration,
  useGenerationState,
} from '../services/generationStore.ts';
import {
  composeIdeaDraftText,
  useIdeasCatalog,
} from '../services/ideasCache.ts';
import {
  DraftSyncController,
  pickNewerDraft,
  readLocalCastOverrides,
  readLocalDraft,
  saveLocalCastOverrides,
  saveLocalDraft,
} from '../services/localDraft.ts';
import {
  EMPTY_PROFILE,
  generateNewContentId,
  getContentById,
  getUserProfile,
  listGlossaryForPrompt,
  listRecentContents,
  saveContentDoc,
  type ContentDoc,
  type ContentKind,
  type ContentPodcastMeta,
  type ContentStage,
  type GlossaryItem,
  type UserProfile,
} from '../services/store.ts';
import { replaceDraftParagraph } from '../utils/draftUtils.ts';

interface EditableArticleState {
  kind: ContentKind;
  title: string;
  idea: string;
  genreId: string;
  styleId: string;
  stage: ContentStage;
  outline: string;
  outlineCandidate: string;
  text: string;
  textCandidate: string;
  textUpdatedAt?: string;
  podcast?: ContentPodcastMeta | null;
}

const ACTIVE_WRITE_ID_KEY = 'huetim_active_write_id';
const ACTIVE_WRITE_PERSISTED_KEY = 'huetim_active_write_persisted';
const ACTIVE_WRITE_PODCAST_KEY = 'huetim_active_write_open_podcast';

const ARTICLE_STAGE_LABEL: Record<ContentStage, string> = {
  idea: 'Ý tưởng',
  outline: 'Dàn ý',
  draft: 'Bản thảo',
  final: 'Hoàn thiện',
};

const PODCAST_STAGE_LABEL: Record<ContentStage, string> = {
  idea: 'Ý tưởng',
  outline: 'Dàn ý',
  draft: 'Kịch bản',
  final: 'Hoàn thiện',
};

function createEmptyEditable(kind: ContentKind = 'article'): EditableArticleState {
  return {
    kind,
    title: '',
    idea: '',
    genreId: 'bc1-tin',
    styleId: 'g1',
    stage: 'idea',
    outline: '',
    outlineCandidate: '',
    text: '',
    textCandidate: '',
    textUpdatedAt: undefined,
    podcast: undefined,
  };
}

function readStoredActiveId(): string {
  try {
    const existing = sessionStorage.getItem(ACTIVE_WRITE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,128}$/.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage error
  }
  const fresh = generateNewContentId();
  try {
    sessionStorage.setItem(ACTIVE_WRITE_ID_KEY, fresh);
  } catch {
    // Ignore
  }
  return fresh;
}

function storeActiveId(id: string): void {
  try {
    sessionStorage.setItem(ACTIVE_WRITE_ID_KEY, id);
  } catch {
    // Ignore
  }
}

export default function WritePage({ uid }: { uid: string }) {
  const { showToast } = useToast();
  const online = useOnlineStatus();
  const generation = useGenerationState();
  const ideasCatalog = useIdeasCatalog(uid);

  const [initialState] = useState<{
    id: string;
    doc: EditableArticleState;
    isPersisted: boolean;
    openPodcast: boolean;
  }>(() => {
    const id = readStoredActiveId();
    const local = readLocalDraft<Partial<EditableArticleState>>(id);
    const kind: ContentKind =
      local?.data?.kind === 'podcast' ? 'podcast' : 'article';
    const doc = local?.data
      ? { ...createEmptyEditable(kind), ...local.data, kind }
      : createEmptyEditable('article');
    let isPersisted = false;
    let openPodcast = Boolean(doc.podcast?.audioId);
    try {
      isPersisted = sessionStorage.getItem(ACTIVE_WRITE_PERSISTED_KEY) === id;
      if (sessionStorage.getItem(ACTIVE_WRITE_PODCAST_KEY) === id) {
        openPodcast = true;
        sessionStorage.removeItem(ACTIVE_WRITE_PODCAST_KEY);
      }
    } catch {
      // Ignore storage error
    }
    return { id, doc, isPersisted, openPodcast };
  });

  const [writeMode, setWriteMode] = useState<ContentKind>(initialState.doc.kind);
  const [contentId, setContentId] = useState<string>(initialState.id);
  const [docState, setDocState] = useState<EditableArticleState>(initialState.doc);
  const [articlePodcastOpen, setArticlePodcastOpen] = useState<boolean>(
    initialState.openPodcast
  );

  const [undoSnapshot, setUndoSnapshot] = useState<{
    outline: string;
    text: string;
  } | null>(null);
  const [pendingSectionIdx, setPendingSectionIdx] = useState<number | null>(null);

  const [genres, setGenres] = useState<GenreMetaItem[]>([]);
  const [styles, setStyles] = useState<StyleMetaItem[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [recentItems, setRecentItems] = useState<ContentDoc[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [glossary, setGlossary] = useState<GlossaryItem[]>([]);
  const [voices, setVoices] = useState<TtsVoiceItem[]>([]);
  const [defaultVoicePresetId, setDefaultVoicePresetId] = useState<string>('van-son');
  const [castOverrides, setCastOverrides] = useState<
    Record<string, CastOverrideSetting>
  >(() => readLocalCastOverrides(initialState.id));

  const isPersistedRef = useRef(initialState.isPersisted);
  const lastSavedTextRef = useRef(
    initialState.isPersisted ? initialState.doc.text : ''
  );
  const syncControllerRef = useRef<DraftSyncController<EditableArticleState> | null>(
    null
  );
  const handledGenerationRef = useRef<string>('');

  const isCurrentDocStreaming =
    generation.contentId === contentId &&
    (generation.status === 'connecting' || generation.status === 'streaming');

  // Load metadata, profile, glossary, and recent contents
  useEffect(() => {
    let active = true;
    setMetaLoading(true);
    setRecentLoading(true);

    Promise.all([fetchGenresMeta(), fetchStylesMeta()])
      .then(([gItems, sItems]) => {
        if (!active) return;
        setGenres(gItems);
        setStyles(sItems);
      })
      .catch((err) => {
        if (active) {
          showToast(
            err instanceof Error
              ? err.message
              : 'Không tải được danh mục thể loại.',
            'error'
          );
        }
      })
      .finally(() => {
        if (active) setMetaLoading(false);
      });

    getUserProfile(uid)
      .then((p) => {
        if (active) setProfile(p);
      })
      .catch(() => {});

    listGlossaryForPrompt(uid)
      .then((items) => {
        if (active) setGlossary(items);
      })
      .catch(() => {});

    listRecentContents(uid, LIST_PAGE_SIZE)
      .then((items) => {
        if (active) setRecentItems(items);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setRecentLoading(false);
      });

    fetchTtsVoices()
      .then((res) => {
        if (!active) return;
        setVoices(res.voices);
        setDefaultVoicePresetId(res.defaultVoicePresetId);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [uid, showToast]);

  // Attach DraftSyncController for active contentId
  useEffect(() => {
    storeActiveId(contentId);

    const controller = new DraftSyncController<EditableArticleState>(
      contentId,
      async (snapshot) => {
        if (!navigator.onLine) {
          return;
        }
        const isNew = !isPersistedRef.current;
        const textChanged = snapshot.text !== lastSavedTextRef.current;
        const defaultTitle =
          snapshot.kind === 'podcast'
            ? 'Tập podcast chưa đặt tên'
            : 'Bài viết chưa đặt tên';
        await saveContentDoc(
          uid,
          contentId,
          {
            kind: snapshot.kind,
            title: snapshot.title || defaultTitle,
            idea: snapshot.idea,
            genreId: snapshot.genreId,
            styleId: snapshot.styleId,
            stage: snapshot.stage,
            outline: snapshot.outline,
            outlineCandidate: snapshot.outlineCandidate,
            text: snapshot.text,
            textCandidate: snapshot.textCandidate,
            textChanged,
            podcast: snapshot.podcast,
          },
          isNew
        );
        isPersistedRef.current = true;
        lastSavedTextRef.current = snapshot.text;
        try {
          sessionStorage.setItem(ACTIVE_WRITE_PERSISTED_KEY, contentId);
        } catch {
          // Ignore storage error
        }

        const nowIso = new Date().toISOString();
        setRecentItems((prev) => {
          const updated: ContentDoc = {
            id: contentId,
            kind: snapshot.kind,
            title: snapshot.title || defaultTitle,
            idea: snapshot.idea,
            genreId: snapshot.genreId,
            styleId: snapshot.styleId,
            stage: snapshot.stage,
            outline: snapshot.outline,
            outlineCandidate: snapshot.outlineCandidate,
            text: snapshot.text,
            textCandidate: snapshot.textCandidate,
            textUpdatedAt: snapshot.textUpdatedAt ?? nowIso,
            podcast: snapshot.podcast ?? undefined,
            updatedAt: nowIso,
          };
          const filtered = prev.filter((item) => item.id !== contentId);
          return [updated, ...filtered].slice(0, LIST_PAGE_SIZE);
        });
      },
      (error) => {
        const msg =
          error instanceof Error &&
          (error.message.includes('Firestore đã chạm hạn mức') ||
            error.message.includes('resource-exhausted'))
            ? error.message
            : 'Chưa đồng bộ được lên đám mây, bản nháp vẫn được giữ cục bộ trên máy.';
        showToast(msg, 'warning');
      }
    );

    syncControllerRef.current = controller;
    const detachListeners = controller.attachLifecycleListeners();

    return () => {
      detachListeners();
      controller.dispose();
      if (syncControllerRef.current === controller) {
        syncControllerRef.current = null;
      }
    };
  }, [uid, contentId]);

  const updateEditable = useCallback(
    (
      updater: (prev: EditableArticleState) => EditableArticleState,
      options: { skipRemoteSync?: boolean } = {}
    ) => {
      setDocState((prev) => {
        const rawNext = updater(prev);
        const next: EditableArticleState =
          rawNext.text !== prev.text
            ? { ...rawNext, textUpdatedAt: new Date().toISOString() }
            : rawNext;
        if (options.skipRemoteSync) {
          saveLocalDraft(contentId, next);
        } else {
          syncControllerRef.current?.scheduleSave(next);
        }
        return next;
      });
    },
    [contentId]
  );

  // Apply completed generation result cleanly (supports outline, draft, script, and section)
  useEffect(() => {
    if (
      generation.contentId !== contentId ||
      generation.status !== 'done' ||
      !generation.jobId
    ) {
      return;
    }
    const sig = `${generation.jobId}:done`;
    if (handledGenerationRef.current === sig) {
      return;
    }
    handledGenerationRef.current = sig;

    const output = normalizeNfc(generation.streamText);
    if (generation.task === 'outline') {
      updateEditable((prev) => {
        const nextTitle =
          !prev.title.trim() && generation.suggestedTitle
            ? generation.suggestedTitle
            : prev.title;
        if (generation.mode === 'candidate' && prev.outline.trim().length > 0) {
          return {
            ...prev,
            title: nextTitle,
            stage: 'outline',
            outlineCandidate: output,
          };
        }
        return {
          ...prev,
          title: nextTitle,
          stage: 'outline',
          outline: output,
          outlineCandidate: '',
        };
      });
    } else if (generation.task === 'draft' || generation.task === 'script') {
      updateEditable((prev) => {
        if (generation.mode === 'candidate' && prev.text.trim().length > 0) {
          return {
            ...prev,
            stage: 'draft',
            textCandidate: output,
          };
        }
        return {
          ...prev,
          stage: 'draft',
          text: output,
          textCandidate: '',
        };
      });
    } else if (generation.task === 'section' && pendingSectionIdx !== null) {
      const targetIdx = pendingSectionIdx;
      setPendingSectionIdx(null);
      setUndoSnapshot({ outline: docState.outline, text: docState.text });
      updateEditable((prev) => ({
        ...prev,
        text: replaceDraftParagraph(prev.text, targetIdx, output),
      }));
      showToast('Đã cập nhật đoạn vừa viết lại (có thể Hoàn tác trong ⋯).', 'success');
    }
  }, [
    generation,
    contentId,
    pendingSectionIdx,
    docState.outline,
    docState.text,
    updateEditable,
    showToast,
  ]);

  const startFreshDoc = (nextMode: ContentKind) => {
    void syncControllerRef.current?.flush().catch(() => {});
    const freshId = generateNewContentId();
    try {
      sessionStorage.removeItem(ACTIVE_WRITE_PERSISTED_KEY);
      sessionStorage.removeItem(ACTIVE_WRITE_PODCAST_KEY);
    } catch {
      // Ignore
    }
    isPersistedRef.current = false;
    lastSavedTextRef.current = '';
    handledGenerationRef.current = '';
    setUndoSnapshot(null);
    setPendingSectionIdx(null);
    clearGenerationResult();
    setWriteMode(nextMode);
    setContentId(freshId);
    setDocState(createEmptyEditable(nextMode));
    setCastOverrides(readLocalCastOverrides(freshId));
    setArticlePodcastOpen(false);
  };

  const handleNewDoc = () => {
    if (isCurrentDocStreaming) {
      showToast('Đang có lượt tạo văn bản. Hãy dừng hoặc chờ hoàn tất.', 'warning');
      return;
    }
    startFreshDoc(writeMode);
  };

  const handleSwitchMode = (nextMode: ContentKind) => {
    if (nextMode === writeMode) {
      return;
    }
    if (isCurrentDocStreaming) {
      showToast('Đang có lượt tạo văn bản. Hãy dừng hoặc chờ hoàn tất.', 'warning');
      return;
    }
    const isEmptyUntouched =
      !isPersistedRef.current &&
      !docState.title.trim() &&
      !docState.idea.trim() &&
      !docState.outline.trim() &&
      !docState.text.trim() &&
      !docState.podcast?.audioId;

    if (isEmptyUntouched) {
      setWriteMode(nextMode);
      updateEditable((prev) => ({ ...prev, kind: nextMode }), {
        skipRemoteSync: true,
      });
      setArticlePodcastOpen(false);
      return;
    }

    startFreshDoc(nextMode);
  };

  const handleLoadRecent = async (item: ContentDoc) => {
    if (isCurrentDocStreaming) {
      showToast('Đang có lượt tạo văn bản. Hãy dừng hoặc chờ hoàn tất.', 'warning');
      return;
    }
    void syncControllerRef.current?.flush().catch(() => {});

    try {
      const remote = await getContentById(uid, item.id);
      const base = remote ?? item;
      const remoteState: EditableArticleState = {
        kind: base.kind,
        title: base.title,
        idea: base.idea,
        genreId: base.genreId || 'bc1-tin',
        styleId: base.styleId || 'g1',
        stage: base.stage,
        outline: base.outline,
        outlineCandidate: base.outlineCandidate ?? '',
        text: base.text,
        textCandidate: base.textCandidate ?? '',
        textUpdatedAt: base.textUpdatedAt ?? base.updatedAt,
        podcast: base.podcast,
      };
      const localDraft = readLocalDraft<EditableArticleState>(base.id);
      const remoteUpdatedMs = base.updatedAt
        ? Date.parse(base.updatedAt) || 0
        : 0;
      const picked = pickNewerDraft(localDraft, remoteState, remoteUpdatedMs);
      const finalDoc = picked.data
        ? { ...remoteState, ...picked.data, kind: base.kind }
        : remoteState;

      isPersistedRef.current = true;
      lastSavedTextRef.current = base.text;
      try {
        sessionStorage.setItem(ACTIVE_WRITE_PERSISTED_KEY, base.id);
      } catch {
        // Ignore storage error
      }
      handledGenerationRef.current = '';
      setUndoSnapshot(null);
      setPendingSectionIdx(null);
      clearGenerationResult();
      setWriteMode(base.kind);
      setContentId(base.id);
      setDocState(finalDoc);
      setCastOverrides(readLocalCastOverrides(base.id));
      setArticlePodcastOpen(Boolean(finalDoc.podcast?.audioId));
      if (picked.source === 'local') {
        showToast('Đã khôi phục bản nháp cục bộ mới hơn.', 'info');
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không mở được nội dung.',
        'error'
      );
    }
  };

  const triggerOutlineGeneration = (note?: string) => {
    const mode = docState.outline.trim().length > 0 ? 'candidate' : 'replace';
    updateEditable((prev) => ({ ...prev, stage: 'outline' }));
    void startTextGeneration({
      contentId,
      task: 'outline',
      title: normalizeNfc(docState.title),
      idea: normalizeNfc(docState.idea),
      genreId: docState.genreId,
      styleId: docState.styleId,
      outline: normalizeNfc(docState.outline),
      note: note ? normalizeNfc(note) : undefined,
      profile,
      glossary,
      mode,
    });
  };

  const triggerDraftGeneration = (note?: string) => {
    const mode = docState.text.trim().length > 0 ? 'candidate' : 'replace';
    updateEditable((prev) => ({ ...prev, stage: 'draft' }));
    void startTextGeneration({
      contentId,
      task: writeMode === 'podcast' ? 'script' : 'draft',
      title: normalizeNfc(docState.title),
      idea: normalizeNfc(docState.idea),
      genreId: docState.genreId,
      styleId: docState.styleId,
      outline: normalizeNfc(docState.outline),
      currentText: normalizeNfc(docState.text),
      note: note ? normalizeNfc(note) : undefined,
      profile,
      glossary,
      mode,
    });
  };

  const triggerSectionRewrite = (
    targetParagraph: string,
    paragraphIndex: number,
    note?: string
  ) => {
    setPendingSectionIdx(paragraphIndex);
    void startTextGeneration({
      contentId,
      task: 'section',
      title: normalizeNfc(docState.title),
      idea: normalizeNfc(docState.idea),
      genreId: docState.genreId,
      styleId: docState.styleId,
      outline: normalizeNfc(docState.outline),
      currentText: normalizeNfc(docState.text),
      target: normalizeNfc(targetParagraph),
      note: note ? normalizeNfc(note) : undefined,
      profile,
      glossary,
      mode: 'replace',
    });
  };

  const handleFinalize = async () => {
    updateEditable((prev) => ({ ...prev, stage: 'final' }));
    try {
      await syncControllerRef.current?.flush();
      showToast(
        writeMode === 'podcast'
          ? 'Đã lưu kịch bản Podcast ở trạng thái Hoàn thiện.'
          : 'Đã lưu bài viết ở trạng thái Hoàn thiện.',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không lưu được nội dung.',
        'error'
      );
    }
  };

  const handleCopyFinal = async () => {
    const output = docState.title.trim()
      ? `${docState.title.trim()}\n\n${docState.text}`
      : docState.text;
    try {
      await navigator.clipboard.writeText(output);
      showToast(
        writeMode === 'podcast'
          ? 'Đã sao chép kịch bản podcast vào bộ nhớ tạm.'
          : 'Đã sao chép bài viết vào bộ nhớ tạm.',
        'success'
      );
    } catch {
      showToast('Không thể sao chép tự động trên trình duyệt này.', 'error');
    }
  };

  const selectedGenre = useMemo(
    () => genres.find((g) => g.id === docState.genreId),
    [genres, docState.genreId]
  );

  const selectedStyle = useMemo(
    () => styles.find((s) => s.id === docState.styleId),
    [styles, docState.styleId]
  );

  const genresByGroup = useMemo(() => {
    const map = new Map<string, { groupName: string; items: GenreMetaItem[] }>();
    for (const item of genres) {
      const existing = map.get(item.groupId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.groupId, { groupName: item.groupName, items: [item] });
      }
    }
    return Array.from(map.values());
  }, [genres]);

  const genreGroupByGenreId = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of genres) {
      map.set(g.id, g.groupId);
    }
    return map;
  }, [genres]);

  const quickSampleIdeas = useMemo<IdeaCatalogItem[]>(() => {
    if (!ideasCatalog.loaded) {
      return [];
    }
    return selectQuickSampleIdeas({
      genreId: docState.genreId,
      userIdeas: ideasCatalog.userIdeas,
      staticIdeas: ideasCatalog.staticIdeas,
      genreGroupByGenreId,
      limit: 6,
    });
  }, [
    ideasCatalog.loaded,
    ideasCatalog.userIdeas,
    ideasCatalog.staticIdeas,
    docState.genreId,
    genreGroupByGenreId,
  ]);

  const visibleRecentItems = useMemo(
    () => recentItems.filter((item) => item.kind === writeMode).slice(0, 5),
    [recentItems, writeMode]
  );

  const handleApplyQuickSample = (sample: IdeaCatalogItem) => {
    const composed = composeIdeaDraftText(sample);
    updateEditable((prev) => ({
      ...prev,
      title: prev.title.trim() ? prev.title : normalizeNfc(sample.title).slice(0, 300),
      idea: composed,
    }));
  };

  const handleCastOverrideChange = useCallback(
    (
      speaker: string,
      voicePresetId: string,
      voiceMode: 'default' | 'alternate' = 'default'
    ) => {
      setCastOverrides((prev) => {
        const next: Record<string, CastOverrideSetting> = {
          ...prev,
          [speaker]: { voicePresetId, voiceMode },
        };
        saveLocalCastOverrides(contentId, next);
        return next;
      });
    },
    [contentId]
  );

  const isPodcastMode = writeMode === 'podcast';
  const stageLabels = isPodcastMode ? PODCAST_STAGE_LABEL : ARTICLE_STAGE_LABEL;
  const hasDraftText =
    (docState.stage === 'draft' || docState.stage === 'final') &&
    docState.text.trim().length > 0;

  const ideaStepCard = (
    <div className="space-y-4">
      <Card
        title="Ý tưởng và tư liệu thô"
        subtitle="Nhập thông tin thật bạn đang có. Dữ kiện thiếu sẽ được đánh dấu [CẦN BỔ SUNG] thay vì tự bịa."
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-[#1F1535] mb-1">
              {isPodcastMode
                ? 'Tiêu đề tập Podcast (tùy chọn — AI có thể gợi ý khi lập dàn ý)'
                : 'Tiêu đề bài viết (tùy chọn — AI có thể gợi ý khi lập dàn ý)'}
            </span>
            <input
              type="text"
              maxLength={300}
              value={docState.title}
              onChange={(e) =>
                updateEditable((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder={
                isPodcastMode
                  ? 'Ví dụ: Chuyện lửa trại — Lần đầu làm Đội trưởng Thiếu đoàn'
                  : 'Ví dụ: Thiếu đoàn Sóng Xanh dựng bếp dã ngoại dưới mưa'
              }
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[#999999]/60 bg-white text-[#1F1535] font-article-title focus:outline-2 focus:outline-[#622599]"
            />
          </label>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="write-idea-input"
                className="text-sm font-medium text-[#1F1535]"
              >
                Ý tưởng / Sự việc / Ghi chép thực tế
              </label>
              <span
                className={`text-xs tabular-nums ${
                  docState.idea.length > 460
                    ? 'text-[#C42F1C] font-semibold'
                    : 'text-[#5A5A5A]'
                }`}
              >
                {docState.idea.length}/500
              </span>
            </div>
            <textarea
              id="write-idea-input"
              rows={4}
              maxLength={500}
              value={docState.idea}
              onChange={(e) =>
                updateEditable((prev) => ({ ...prev, idea: e.target.value }))
              }
              placeholder="Ghi ngắn gọn ai, làm gì, khi nào, ở đâu, chi tiết đắt hoặc điều bạn muốn nhắn gửi…"
              className="w-full px-3 py-2.5 rounded-[12px] border border-[#999999]/60 bg-white text-[#1F1535] focus:outline-2 focus:outline-[#622599]"
            />
          </div>

          {quickSampleIdeas.length > 0 ? (
            <div className="pt-2 border-t border-[#999999]/20 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5A5A5A]">
                <Lightbulb className="w-3.5 h-3.5 text-[#622599]" aria-hidden="true" />
                <span>
                  Gợi ý mẫu nhanh ({selectedGenre?.name ?? 'theo thể loại'}) — chạm để điền vào ô ý tưởng
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {quickSampleIdeas.map((sample) => (
                  <Chip
                    key={sample.id}
                    label={sample.title}
                    colorIndex={sample.source !== 'static' ? 2 : 0}
                    onClick={() => handleApplyQuickSample(sample)}
                    className="!whitespace-normal !text-left !py-1.5"
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      <Card
        title="Chọn thể loại & giọng điệu"
        subtitle="Hai trục độc lập: thể loại quyết định bộ khung (và nhịp đọc podcast), giọng điệu quyết định cách kể."
      >
        {metaLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              <p className="text-sm font-semibold text-[#1F1535]">
                Thể loại ({genres.length})
              </p>
              {genresByGroup.map((group) => (
                <div key={group.groupName} className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#5A5A5A]">
                    {group.groupName}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {group.items.map((genre) => (
                      <Chip
                        key={genre.id}
                        label={genre.name}
                        colorIndex={genre.colorIndex}
                        selected={docState.genreId === genre.id}
                        onClick={() =>
                          updateEditable((prev) => ({
                            ...prev,
                            genreId: genre.id,
                          }))
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
              {selectedGenre?.purpose ? (
                <div className="p-3 rounded-[10px] bg-[#F4EEF9] text-xs text-[#1F1535] space-y-1">
                  <p>
                    <strong>Mục đích:</strong> {selectedGenre.purpose}
                  </p>
                  {selectedGenre.lengthGuide ? (
                    <p className="text-[#5A5A5A]">
                      <strong>Độ dài:</strong> {selectedGenre.lengthGuide}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="pt-2 border-t border-[#999999]/20 space-y-2.5">
              <p className="text-sm font-semibold text-[#1F1535]">
                Giọng điệu ({styles.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {styles.map((style) => (
                  <Chip
                    key={style.id}
                    label={style.name}
                    colorIndex={style.colorIndex}
                    selected={docState.styleId === style.id}
                    onClick={() =>
                      updateEditable((prev) => ({
                        ...prev,
                        styleId: style.id,
                      }))
                    }
                  />
                ))}
              </div>
              {selectedStyle?.soul ? (
                <p className="text-xs text-[#5A5A5A] bg-[#F4EEF9] px-3 py-2 rounded-[10px]">
                  <strong>Cái hồn {selectedStyle.code}:</strong> {selectedStyle.soul}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </Card>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold text-[#1F1535]">
            {isPodcastMode ? 'Làm Podcast' : 'Viết bài'}
          </h1>
          <p className="text-sm text-[#5A5A5A] mt-0.5">
            {isPodcastMode
              ? 'Từ ý tưởng thô đến dàn ý, kịch bản nói và âm thanh Podcast Hướng đạo Việt Nam.'
              : 'Từ ý tưởng thô đến dàn ý mạch lạc và bản thảo chuẩn Hướng đạo Việt Nam.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            ariaLabel="Chế độ soạn thảo"
            value={writeMode}
            onChange={handleSwitchMode}
            options={[
              { value: 'article', label: 'Bài viết' },
              { value: 'podcast', label: 'Podcast' },
            ]}
          />
          <Button variant="secondary" size="sm" onClick={handleNewDoc}>
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            {isPodcastMode ? 'Tập mới' : 'Bài mới'}
          </Button>
        </div>
      </div>

      <DraftReview
        mode={writeMode}
        stage={docState.stage}
        onSelectStage={(nextStage) =>
          updateEditable((prev) => ({ ...prev, stage: nextStage }))
        }
        ideaContent={ideaStepCard}
        outline={docState.outline}
        outlineCandidate={docState.outlineCandidate}
        onChangeOutline={(next) =>
          updateEditable((prev) => ({ ...prev, outline: next }))
        }
        onAcceptOutlineCandidate={() => {
          if (!docState.outlineCandidate) return;
          setUndoSnapshot({ outline: docState.outline, text: docState.text });
          updateEditable((prev) => ({
            ...prev,
            outline: prev.outlineCandidate,
            outlineCandidate: '',
          }));
        }}
        onDiscardOutlineCandidate={() =>
          updateEditable((prev) => ({ ...prev, outlineCandidate: '' }))
        }
        text={docState.text}
        textCandidate={docState.textCandidate}
        onChangeText={(next) =>
          updateEditable((prev) => ({ ...prev, text: next }))
        }
        onAcceptTextCandidate={() => {
          if (!docState.textCandidate) return;
          setUndoSnapshot({ outline: docState.outline, text: docState.text });
          updateEditable((prev) => ({
            ...prev,
            text: prev.textCandidate,
            textCandidate: '',
          }));
        }}
        onDiscardTextCandidate={() =>
          updateEditable((prev) => ({ ...prev, textCandidate: '' }))
        }
        canUndo={undoSnapshot !== null}
        onUndo={() => {
          if (!undoSnapshot) return;
          const snap = undoSnapshot;
          setUndoSnapshot(null);
          updateEditable((prev) => ({
            ...prev,
            outline: snap.outline,
            text: snap.text,
          }));
          showToast('Đã hoàn tác về bản trước đó.', 'info');
        }}
        generation={generation}
        isCurrentDocStreaming={isCurrentDocStreaming}
        onGenerateOutline={triggerOutlineGeneration}
        onGenerateDraft={triggerDraftGeneration}
        onRewriteSection={triggerSectionRewrite}
        onFinalize={() => void handleFinalize()}
        onCopyFinal={() => void handleCopyFinal()}
        onStopGeneration={() => void stopGeneration()}
        onRetryGeneration={() => void retryLastGeneration()}
        online={online}
        canGenerateOutline={
          docState.idea.trim().length > 0 || docState.title.trim().length > 0
        }
        canGenerateDraft={
          docState.outline.trim().length > 0 || docState.idea.trim().length > 0
        }
        voices={voices}
        defaultVoicePresetId={docState.podcast?.voicePresetId || defaultVoicePresetId}
        castOverrides={castOverrides}
        onCastOverrideChange={handleCastOverrideChange}
      />

      {hasDraftText ? (
        isPodcastMode || articlePodcastOpen ? (
          <AudioPlayerCard
            uid={uid}
            contentId={contentId}
            title={docState.title}
            text={docState.text}
            genreId={docState.genreId}
            styleId={docState.styleId}
            mode={writeMode}
            savedPodcast={docState.podcast}
            audioTextAt={docState.textUpdatedAt}
            castOverrides={castOverrides}
            online={online}
            onApplyCastRecommendations={(nextOverrides) => {
              setCastOverrides(nextOverrides);
              saveLocalCastOverrides(contentId, nextOverrides);
            }}
            onPodcastUpdated={(nextPodcast) => {
              updateEditable((prev) => ({
                ...prev,
                podcast: nextPodcast,
              }));
            }}
          />
        ) : (
          <Card
            title="Chuyển bài viết thành Podcast"
            subtitle="Đọc nguyên văn bài viết hiện có bằng giọng đọc Podcast (không đổi văn bản bài viết, tự áp dụng từ điển cách đọc)."
          >
            <Button
              variant="primary"
              onClick={() => setArticlePodcastOpen(true)}
            >
              <Headphones className="w-4 h-4" aria-hidden="true" />
              Tạo Podcast
            </Button>
          </Card>
        )
      ) : null}

      <Card
        title="Gần đây"
        subtitle={
          isPodcastMode
            ? 'Tối đa 5 tập Podcast lưu gần nhất trên đám mây (bấm để mở lại).'
            : 'Tối đa 5 bài viết lưu gần nhất trên đám mây (bấm để mở lại).'
        }
      >
        {recentLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : visibleRecentItems.length === 0 ? (
          <div className="flex items-start gap-2.5 text-sm text-[#5A5A5A] py-1">
            <Sparkles className="w-4 h-4 text-[#622599] shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              {isPodcastMode
                ? 'Chưa có tập Podcast nào được lưu. Khi bạn nhập ý tưởng hoặc tạo kịch bản, bản nháp sẽ tự lưu cục bộ và đồng bộ lên tài khoản.'
                : 'Chưa có bài viết nào được lưu. Khi bạn nhập ý tưởng hoặc tạo dàn ý, bản nháp sẽ tự lưu cục bộ và đồng bộ lên tài khoản.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleRecentItems.map((item) => {
              const isSelected = item.id === contentId;
              const dateLabel = item.updatedAt ? formatDateVi(item.updatedAt) : '';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleLoadRecent(item)}
                  className={`w-full min-h-[44px] p-3 rounded-[12px] border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#622599] bg-[#F4EEF9]'
                      : 'border-[#999999]/25 bg-white hover:bg-[#F4EEF9]/60'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1F1535] truncate">
                      {item.title ||
                        (isPodcastMode
                          ? 'Tập podcast chưa đặt tên'
                          : 'Bài viết chưa đặt tên')}
                    </p>
                    <p className="text-xs text-[#5A5A5A] mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{stageLabels[item.stage]}</span>
                      {item.podcast?.audioId ? (
                        <span className="text-[#622599] font-medium">
                          • Có audio
                        </span>
                      ) : null}
                      {dateLabel ? <span>• {dateLabel}</span> : null}
                    </p>
                  </div>
                  <History className="w-4 h-4 text-[#622599] shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
