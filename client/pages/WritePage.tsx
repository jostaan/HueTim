import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, Headphones, History, Lightbulb, Sparkles } from 'lucide-react';
import {
  DEFAULT_WORKFLOW_STATE,
  MAX_AI_HISTORY,
  type AiHistoryEntry,
  type WorkflowState,
} from '../../shared/content.ts';
import {
  selectQuickSampleIdeas,
  type IdeaCatalogItem,
} from '../../shared/ideas.ts';
import type { PronunciationEntry } from '../../shared/pronunciation.ts';
import type { CastOverrideSetting } from '../../shared/scriptDialogue.ts';
import { formatDateVi, normalizeNfc } from '../../shared/vi.ts';
import { AudioPlayerCard } from '../components/AudioPlayerCard.tsx';
import { DraftReview } from '../components/DraftReview.tsx';
import {
  QuickCreateFlow,
  type WorkflowAcceptPayload,
  type WorkflowSyncPayload,
} from '../components/QuickCreateFlow.tsx';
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
  clearGenerationRecovery,
  clearGenerationResult,
  restoreGenerationRecovery,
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
  getPronunciationDict,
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
import {
  WORKFLOW_STATE_META,
  estimatePodcastDurationSec,
  estimateTtsCalls,
  formatEstimatedDurationVi,
} from '../services/workflowClient.ts';
import { replaceDraftParagraph } from '../utils/draftUtils.ts';

interface EditableArticleState {
  kind: ContentKind;
  title: string;
  idea: string;
  genreId: string;
  styleId: string;
  stage: ContentStage;
  workflowState?: WorkflowState;
  aiHistory?: AiHistoryEntry[];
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
    workflowState: DEFAULT_WORKFLOW_STATE,
    aiHistory: [],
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
  const [pronunciation, setPronunciation] = useState<PronunciationEntry[]>([]);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [podcastAutoStartNonce, setPodcastAutoStartNonce] = useState(0);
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
  const handledPartialRef = useRef<string>('');
  const podcastSectionRef = useRef<HTMLDivElement | null>(null);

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

    getPronunciationDict(uid)
      .then((items) => {
        if (active) setPronunciation(items);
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

  // Attempt to restore any interrupted or still-running server job for this contentId
  useEffect(() => {
    void restoreGenerationRecovery(contentId).then((restored) => {
      if (restored) {
        showToast(
          'Đã khôi phục phần nội dung AI từ phiên tạo trước đó.',
          'info'
        );
      }
    });
  }, [contentId, showToast]);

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
            workflowState: snapshot.workflowState ?? DEFAULT_WORKFLOW_STATE,
            aiHistory: Array.isArray(snapshot.aiHistory)
              ? snapshot.aiHistory.slice(-MAX_AI_HISTORY)
              : undefined,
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
            workflowState: snapshot.workflowState ?? DEFAULT_WORKFLOW_STATE,
            aiHistory: snapshot.aiHistory,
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
    clearGenerationRecovery(contentId);
  }, [
    generation,
    contentId,
    pendingSectionIdx,
    docState.outline,
    docState.text,
    updateEditable,
    showToast,
  ]);

  // Auto-protect partial generated output on stream error/cancel so user never loses work
  useEffect(() => {
    if (
      generation.contentId !== contentId ||
      (generation.status !== 'error' && generation.status !== 'cancelled')
    ) {
      return;
    }
    const partial = normalizeNfc(generation.streamText);
    if (!partial.trim()) {
      return;
    }
    if (generation.task !== 'outline' && generation.task !== 'draft' && generation.task !== 'script') {
      return;
    }
    const sig = `${generation.jobId ?? 'local'}:${generation.status}:${partial.length}`;
    if (handledPartialRef.current === sig) {
      return;
    }
    handledPartialRef.current = sig;

    if (generation.task === 'outline') {
      updateEditable((prev) => {
        if (!prev.outline.trim()) {
          return {
            ...prev,
            stage: 'outline',
            outline: partial,
          };
        }
        return {
          ...prev,
          stage: 'outline',
          outlineCandidate: partial,
        };
      });
      showToast('Đã tự động giữ lại phần dàn ý AI đã viết vào bản nháp.', 'info');
    } else {
      updateEditable((prev) => {
        if (!prev.text.trim()) {
          return {
            ...prev,
            stage: 'draft',
            text: partial,
          };
        }
        return {
          ...prev,
          stage: 'draft',
          textCandidate: partial,
        };
      });
      showToast(
        generation.task === 'script'
          ? 'Đã tự động giữ lại phần kịch bản AI đã viết vào bản nháp.'
          : 'Đã tự động giữ lại phần bản thảo AI đã viết vào bản nháp.',
        'info'
      );
    }
  }, [generation, contentId, updateEditable, showToast]);

  const handleKeepPartial = useCallback(() => {
    const partial = normalizeNfc(generation.streamText);
    if (!partial.trim()) {
      return;
    }
    if (generation.task === 'outline') {
      setUndoSnapshot({ outline: docState.outline, text: docState.text });
      updateEditable((prev) => ({
        ...prev,
        stage: 'outline',
        outline: partial,
        outlineCandidate: '',
      }));
      clearGenerationResult(contentId);
      showToast('Đã lưu phần dàn ý đã tạo vào bài viết.', 'success');
    } else if (generation.task === 'draft' || generation.task === 'script') {
      setUndoSnapshot({ outline: docState.outline, text: docState.text });
      updateEditable((prev) => ({
        ...prev,
        stage: 'draft',
        text: partial,
        textCandidate: '',
      }));
      clearGenerationResult(contentId);
      showToast('Đã lưu phần nội dung đã tạo vào bài viết.', 'success');
    }
  }, [
    generation.streamText,
    generation.task,
    docState.outline,
    docState.text,
    contentId,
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
    handledPartialRef.current = '';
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
        workflowState: base.workflowState ?? DEFAULT_WORKFLOW_STATE,
        aiHistory: base.aiHistory ?? [],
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
    handledPartialRef.current = '';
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
  const activeWorkflowState: WorkflowState =
    docState.workflowState ?? DEFAULT_WORKFLOW_STATE;
  const hasDraftText =
    (docState.stage === 'draft' || docState.stage === 'final') &&
    docState.text.trim().length > 0;
  const isPolishedOrPodcastReady =
    activeWorkflowState === 'polished' ||
    activeWorkflowState === 'podcastReady' ||
    docState.stage === 'final';
  const podcastEstimate = useMemo(
    () => estimateTtsCalls(docState.text),
    [docState.text]
  );
  const podcastDurationLabel = useMemo(
    () =>
      formatEstimatedDurationVi(
        estimatePodcastDurationSec(podcastEstimate.words)
      ),
    [podcastEstimate.words]
  );

  const handleLaunchPodcastCreation = () => {
    if (!online) {
      showToast('Đang ngoại tuyến. Cần kết nối mạng để tạo Podcast.', 'warning');
      return;
    }
    setArticlePodcastOpen(true);
    setPodcastAutoStartNonce((prev) => prev + 1);
    window.setTimeout(() => {
      podcastSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
  };

  const handleOpenQuickCreate = () => {
    if (isCurrentDocStreaming) {
      showToast('Đang có lượt tạo văn bản. Hãy dừng hoặc chờ hoàn tất.', 'warning');
      return;
    }
    // Start a fresh document id if current article already has generated text so we don't overwrite it.
    if (docState.text.trim().length > 0 || docState.podcast?.audioId) {
      startFreshDoc('article');
    }
    setQuickCreateOpen(true);
  };

  const handleWorkflowSyncProgress = useCallback(
    (payload: WorkflowSyncPayload) => {
      updateEditable((prev) => ({
        ...prev,
        title: payload.title !== undefined ? payload.title : prev.title,
        idea: payload.idea !== undefined ? payload.idea : prev.idea,
        genreId: payload.genreId ?? prev.genreId,
        styleId: payload.styleId ?? prev.styleId,
        outline: payload.outline !== undefined ? payload.outline : prev.outline,
        text: payload.text !== undefined ? payload.text : prev.text,
        workflowState: payload.workflowState,
        aiHistory:
          payload.aiHistory.length > 0
            ? payload.aiHistory.slice(-MAX_AI_HISTORY)
            : prev.aiHistory,
        stage:
          payload.workflowState === 'podcastReady' ||
          payload.workflowState === 'polished'
            ? 'final'
            : payload.workflowState === 'draft'
              ? 'draft'
              : payload.workflowState === 'outline'
                ? 'outline'
                : prev.stage,
      }));
    },
    [updateEditable]
  );

  const handleWorkflowAcceptResult = useCallback(
    (payload: WorkflowAcceptPayload) => {
      updateEditable((prev) => ({
        ...prev,
        kind: 'article',
        title: payload.title || prev.title,
        idea: payload.idea,
        genreId: payload.genreId,
        styleId: payload.styleId,
        outline: payload.outline,
        outlineCandidate: '',
        text: payload.text,
        textCandidate: '',
        stage: 'final',
        workflowState: payload.workflowState,
        aiHistory: payload.aiHistory.slice(-MAX_AI_HISTORY),
      }));
      setWriteMode('article');
      void syncControllerRef.current?.flush().catch(() => {});
      showToast('Đã chấp nhận bài viết và lưu vào bản nháp.', 'success');
    },
    [updateEditable, showToast]
  );

  const ideaStepCard = (
    <div className="space-y-4">
      <Card
        title="Ý tưởng và tư liệu thô"
        subtitle="Nhập thông tin thật bạn đang có. Dữ kiện thiếu sẽ được đánh dấu [CẦN BỔ SUNG] thay vì tự bịa."
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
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
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] font-article-title focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="write-idea-input"
                className="text-sm font-medium text-[var(--color-ink)]"
              >
                Ý tưởng / Sự việc / Ghi chép thực tế
              </label>
              <span
                className={`text-xs tabular-nums ${
                  docState.idea.length > 460
                    ? 'text-[#B42A1B] dark:text-[#FF8A7A] font-semibold'
                    : 'text-[var(--color-muted)]'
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
              className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </div>

          {quickSampleIdeas.length > 0 ? (
            <div className="pt-2 border-t border-[var(--color-hairline)] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-muted)]">
                <Lightbulb className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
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
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                Thể loại ({genres.length})
              </p>
              {genresByGroup.map((group) => (
                <div key={group.groupName} className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--color-muted)]">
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
                <div className="p-3 rounded-[10px] bg-[var(--bg-subtle)] text-xs text-[var(--color-ink)] space-y-1">
                  <p>
                    <strong>Mục đích:</strong> {selectedGenre.purpose}
                  </p>
                  {selectedGenre.lengthGuide ? (
                    <p className="text-[var(--color-muted)]">
                      <strong>Độ dài:</strong> {selectedGenre.lengthGuide}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="pt-2 border-t border-[var(--color-hairline)] space-y-2.5">
              <p className="text-sm font-semibold text-[var(--color-ink)]">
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
                <p className="text-xs text-[var(--color-muted)] bg-[var(--bg-subtle)] px-3 py-2 rounded-[10px]">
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
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">
              {isPodcastMode ? 'Làm Podcast' : 'Viết bài'}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-[#245C36]/10 text-[#245C36] dark:text-[#7CD196] text-xs font-semibold whitespace-nowrap">
              {WORKFLOW_STATE_META[activeWorkflowState].label}
            </span>
          </div>
          <p className="text-sm text-[var(--color-muted)] mt-0.5">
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

      {!isPodcastMode ? (
        <Button
          variant="primary"
          onClick={handleOpenQuickCreate}
          className="w-full min-h-[52px] text-[15px] shadow-sm"
        >
          <Sparkles className="w-5 h-5 text-[#E8B931]" aria-hidden="true" />
          <span>Tạo bài mới</span>
        </Button>
      ) : null}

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
        onKeepPartial={handleKeepPartial}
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
        activeSectionIdx={pendingSectionIdx}
      />

      {hasDraftText ? (
        <div ref={podcastSectionRef} className="scroll-mt-4">
          {isPodcastMode || articlePodcastOpen ? (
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
              autoStartNonce={podcastAutoStartNonce}
              onApplyCastRecommendations={(nextOverrides) => {
                setCastOverrides(nextOverrides);
                saveLocalCastOverrides(contentId, nextOverrides);
              }}
              onPodcastUpdated={(nextPodcast) => {
                updateEditable((prev) => ({
                  ...prev,
                  podcast: nextPodcast,
                  workflowState: nextPodcast
                    ? 'podcastReady'
                    : prev.workflowState,
                }));
              }}
            />
          ) : (
            <Card
              title={
                activeWorkflowState === 'podcastReady'
                  ? 'Sẵn sàng chuyển sang Podcast'
                  : 'Chuyển bài viết thành Podcast'
              }
              subtitle="Tự động chia đoạn tối ưu bằng giọng đọc MP3 CBR 48 kbps (áp dụng từ điển cách đọc, không sửa văn bản gốc)."
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink)]">
                  {isPolishedOrPodcastReady ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#245C36]/10 text-[#245C36] dark:text-[#7CD196] font-semibold">
                      {WORKFLOW_STATE_META[activeWorkflowState].label}
                    </span>
                  ) : null}
                  {podcastEstimate.calls > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196] font-semibold tabular-nums">
                      ≈ {podcastEstimate.calls} lượt TTS · {podcastDurationLabel}
                    </span>
                  ) : null}
                </div>
                <Button
                  variant="primary"
                  disabled={!online || podcastEstimate.calls === 0}
                  onClick={handleLaunchPodcastCreation}
                  className="w-full min-h-[52px] text-[15px] shadow-sm"
                >
                  <Headphones className="w-5 h-5 text-[#E8B931]" aria-hidden="true" />
                  <span>
                    {podcastEstimate.calls > 0
                      ? `Tạo Podcast (≈ ${podcastEstimate.calls} lượt TTS · ${podcastDurationLabel})`
                      : 'Tạo Podcast'}
                  </span>
                </Button>
              </div>
            </Card>
          )}
        </div>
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
          <div className="flex items-start gap-2.5 text-sm text-[var(--color-muted)] py-1">
            <Sparkles className="w-4 h-4 text-[#245C36] dark:text-[#7CD196] shrink-0 mt-0.5" aria-hidden="true" />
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
                      ? 'border-[#245C36] bg-[var(--bg-subtle)]'
                      : 'border-[var(--color-hairline)] bg-[var(--bg-card)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
                      {item.title ||
                        (isPodcastMode
                          ? 'Tập podcast chưa đặt tên'
                          : 'Bài viết chưa đặt tên')}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{stageLabels[item.stage]}</span>
                      {item.podcast?.audioId ? (
                        <span className="text-[#245C36] dark:text-[#7CD196] font-medium">
                          • Có audio
                        </span>
                      ) : null}
                      {dateLabel ? <span>• {dateLabel}</span> : null}
                    </p>
                  </div>
                  <History className="w-4 h-4 text-[#245C36] dark:text-[#7CD196] shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {quickCreateOpen ? (
        <QuickCreateFlow
          open={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          contentId={contentId}
          initialTitle={docState.title}
          initialIdea={docState.idea}
          initialGenreId={docState.genreId}
          initialStyleId={docState.styleId}
          initialWorkflowState={activeWorkflowState}
          genres={genres}
          styles={styles}
          profile={profile}
          glossary={glossary}
          pronunciation={pronunciation}
          online={online}
          onSyncProgress={handleWorkflowSyncProgress}
          onAcceptResult={handleWorkflowAcceptResult}
        />
      ) : null}
    </div>
  );
}
