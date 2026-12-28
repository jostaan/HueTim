import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Undo2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import {
  WORKFLOW_STATES,
  type AiHistoryEntry,
  type WorkflowState,
} from '../../shared/content.ts';
import type { PronunciationEntry } from '../../shared/pronunciation.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import type { GenreMetaItem, StyleMetaItem } from '../services/api.ts';
import {
  startTextGeneration,
  stopGeneration,
  useGenerationState,
} from '../services/generationStore.ts';
import type { GlossaryItem, UserProfile } from '../services/store.ts';
import {
  WORKFLOW_LENGTH_OPTIONS,
  WORKFLOW_STATE_META,
  WORKFLOW_STEP_LABELS,
  estimateTtsCalls,
  formatDraftDataToMarkdown,
  formatOutlineDataToMarkdown,
  formatWorkflowErrorVi,
  getWorkflowProgressPercent,
  runCreateWorkflowStream,
  type WorkflowDraftData,
  type WorkflowMetadataData,
  type WorkflowOutlineData,
  type WorkflowPolishData,
  type WorkflowStepId,
} from '../services/workflowClient.ts';
import {
  countVietnameseWords,
  replaceDraftParagraph,
  splitDraftParagraphs,
} from '../utils/draftUtils.ts';
import { Button } from './ui/Button.tsx';
import { Chip, KeySlotChip } from './ui/Chip.tsx';
import { Segmented } from './ui/Segmented.tsx';
import { useToast } from './ui/Toast.tsx';

type FlowPhase = 'input' | 'streaming' | 'review';
type ReviewTab = 'polished' | 'outline' | 'critique';
type RegenTarget = 'outline' | 'draft' | `paragraph:${number}`;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as Record<string, unknown>;
  const ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as SpeechRecognitionCtor) : null;
}

export interface WorkflowSyncPayload {
  title?: string;
  idea?: string;
  genreId?: string;
  styleId?: string;
  outline?: string;
  text?: string;
  workflowState: WorkflowState;
  aiHistory: AiHistoryEntry[];
}

export interface WorkflowAcceptPayload {
  title: string;
  idea: string;
  genreId: string;
  styleId: string;
  outline: string;
  text: string;
  workflowState: WorkflowState;
  aiHistory: AiHistoryEntry[];
  summary?: string;
  tags?: string[];
  openPodcastSuggestions?: boolean;
}

export interface QuickCreateFlowProps {
  open: boolean;
  onClose: () => void;
  contentId: string;
  initialTitle: string;
  initialIdea: string;
  initialGenreId: string;
  initialStyleId: string;
  initialWorkflowState?: WorkflowState;
  genres: GenreMetaItem[];
  styles: StyleMetaItem[];
  profile: UserProfile;
  glossary: GlossaryItem[];
  pronunciation: PronunciationEntry[];
  online: boolean;
  onSyncProgress: (payload: WorkflowSyncPayload) => void;
  onAcceptResult: (payload: WorkflowAcceptPayload) => void;
}

const ORDERED_STEPS: readonly WorkflowStepId[] = [
  'outline',
  'draft',
  'polish',
  'metadata',
];

const QUICK_POPULAR_GENRE_IDS = [
  'bc1-tin',
  'bc3-kysu',
  'bc2-binhluan',
  'gd1-baitap',
  'st1-truyen',
];

export function QuickCreateFlow({
  open,
  onClose,
  contentId,
  initialTitle,
  initialIdea,
  initialGenreId,
  initialStyleId,
  initialWorkflowState = 'idea',
  genres,
  styles,
  profile,
  glossary,
  pronunciation,
  online,
  onSyncProgress,
  onAcceptResult,
}: QuickCreateFlowProps) {
  const { showToast } = useToast();
  const sectionGen = useGenerationState();

  const [phase, setPhase] = useState<FlowPhase>('input');
  const [titleInput, setTitleInput] = useState(initialTitle);
  const [ideaInput, setIdeaInput] = useState(initialIdea);
  const [genreId, setGenreId] = useState(initialGenreId || 'bc1-tin');
  const [styleId, setStyleId] = useState(initialStyleId || 'g1');
  const [lengthId, setLengthId] = useState<'short' | 'medium' | 'long'>('medium');
  const [showOptionalTitle, setShowOptionalTitle] = useState(
    Boolean(initialTitle.trim())
  );

  // Voice input support
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Live workflow state & streamed outputs
  const [workflowState, setWorkflowState] =
    useState<WorkflowState>(initialWorkflowState);
  const [activeStep, setActiveStep] = useState<WorkflowStepId | null>(null);
  const [completedSteps, setCompletedSteps] = useState<WorkflowStepId[]>([]);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [activeKeySlot, setActiveKeySlot] = useState<number | 'sys' | null>(null);
  const [aiHistory, setAiHistory] = useState<AiHistoryEntry[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [streamErrorRetryable, setStreamErrorRetryable] = useState(true);

  const [outlineData, setOutlineData] = useState<WorkflowOutlineData | null>(null);
  const [outlineMarkdown, setOutlineMarkdown] = useState('');
  const [draftPreview, setDraftPreview] = useState('');
  const [polishData, setPolishData] = useState<WorkflowPolishData | null>(null);
  const [finalTitle, setFinalTitle] = useState('');
  const [finalText, setFinalText] = useState('');
  const [metadataData, setMetadataData] = useState<WorkflowMetadataData | null>(null);

  // Review / light edit / regenerate part X state
  const [reviewTab, setReviewTab] = useState<ReviewTab>('polished');
  const [isEditingText, setIsEditingText] = useState(false);
  const [isEditingOutline, setIsEditingOutline] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenTarget, setRegenTarget] = useState<RegenTarget>('paragraph:0');
  const [regenNote, setRegenNote] = useState('');
  const [pendingRegenTarget, setPendingRegenTarget] = useState<RegenTarget | null>(
    null
  );
  const [selectedParagraphIdx, setSelectedParagraphIdx] = useState<number | null>(
    null
  );
  const [paragraphNote, setParagraphNote] = useState('');
  const [paragraphError, setParagraphError] = useState<string | null>(null);
  const [paragraphUndoText, setParagraphUndoText] = useState<string | null>(null);
  const handledRegenJobRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);

  // Sync initial fields when sheet opens
  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsRecording(false);
      return;
    }
    if (phase === 'input') {
      setTitleInput(initialTitle);
      setIdeaInput(initialIdea);
      setGenreId(initialGenreId || genres[0]?.id || 'bc1-tin');
      setStyleId(initialStyleId || styles[0]?.id || 'g1');
      setWorkflowState(initialWorkflowState);
      setShowOptionalTitle(Boolean(initialTitle.trim()));
      setStreamError(null);
    }
  }, [
    open,
    initialTitle,
    initialIdea,
    initialGenreId,
    initialStyleId,
    initialWorkflowState,
    genres,
    styles,
    phase,
  ]);

  // Close with Escape when not actively streaming
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && phase !== 'streaming' && !pendingRegenTarget) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, phase, pendingRegenTarget, onClose]);

  // Cleanup active streams & speech recognition on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop();
    };
  }, []);

  // Watch regeneration results from existing generationStore
  useEffect(() => {
    if (!pendingRegenTarget || sectionGen.contentId !== contentId) {
      return;
    }
    if (sectionGen.status === 'error' || sectionGen.status === 'cancelled') {
      if (sectionGen.status === 'error' && sectionGen.errorMessage) {
        const formattedErr = formatWorkflowErrorVi(sectionGen.errorMessage);
        if (pendingRegenTarget.startsWith('paragraph:')) {
          setParagraphError(formattedErr);
        }
        showToast(formattedErr, 'error');
      } else if (sectionGen.status === 'cancelled') {
        showToast('Đã dừng viết lại đoạn.', 'info');
      }
      setPendingRegenTarget(null);
      return;
    }
    if (sectionGen.status !== 'done' || !sectionGen.jobId) {
      return;
    }
    const sig = `${sectionGen.jobId}:${pendingRegenTarget}`;
    if (handledRegenJobRef.current === sig) {
      return;
    }
    handledRegenJobRef.current = sig;

    const output = normalizeNfc(sectionGen.streamText).trim();
    const target = pendingRegenTarget;
    setPendingRegenTarget(null);
    setRegenOpen(false);
    setRegenNote('');
    setParagraphError(null);

    if (!output) {
      return;
    }

    if (target === 'outline') {
      setOutlineMarkdown(output);
      setReviewTab('outline');
      onSyncProgress({
        outline: output,
        workflowState,
        aiHistory,
      });
      showToast('Đã tạo lại dàn ý.', 'success');
    } else if (target === 'draft') {
      setParagraphUndoText(finalText);
      setFinalText(output);
      setReviewTab('polished');
      onSyncProgress({
        text: output,
        workflowState: 'polished',
        aiHistory,
      });
      setWorkflowState('polished');
      showToast('Đã tạo lại toàn bộ bản viết.', 'success');
    } else {
      const idx = Number(target.split(':')[1] ?? '0');
      const baseText = finalText || draftPreview;
      setParagraphUndoText(baseText);
      const nextText = replaceDraftParagraph(baseText, idx, output);
      setFinalText(nextText);
      setSelectedParagraphIdx(null);
      setParagraphNote('');
      setReviewTab('polished');
      onSyncProgress({
        text: nextText,
        workflowState,
        aiHistory,
      });
      showToast(`Đã viết lại đoạn ${idx + 1}.`, 'success');
    }
  }, [
    pendingRegenTarget,
    sectionGen,
    contentId,
    finalText,
    draftPreview,
    workflowState,
    aiHistory,
    onSyncProgress,
    showToast,
  ]);

  const activeDraftText = finalText || draftPreview;
  const paragraphs = useMemo(
    () => splitDraftParagraphs(activeDraftText),
    [activeDraftText]
  );
  const wordCount = useMemo(
    () => countVietnameseWords(activeDraftText),
    [activeDraftText]
  );
  const ttsEstimate = useMemo(
    () => estimateTtsCalls(activeDraftText),
    [activeDraftText]
  );
  const progressPercent = useMemo(
    () =>
      getWorkflowProgressPercent(
        phase,
        completedSteps,
        activeStep,
        Boolean(streamError)
      ),
    [phase, completedSteps, activeStep, streamError]
  );
  const selectedGenre = useMemo(
    () => genres.find((g) => g.id === genreId),
    [genres, genreId]
  );
  const selectedStyle = useMemo(
    () => styles.find((s) => s.id === styleId),
    [styles, styleId]
  );
  const selectedLength = useMemo(
    () =>
      WORKFLOW_LENGTH_OPTIONS.find((l) => l.id === lengthId) ??
      WORKFLOW_LENGTH_OPTIONS[1],
    [lengthId]
  );

  const quickGenres = useMemo(() => {
    const picked = QUICK_POPULAR_GENRE_IDS.map((id) =>
      genres.find((g) => g.id === id)
    ).filter((item): item is GenreMetaItem => Boolean(item));
    return picked.length >= 3 ? picked : genres.slice(0, 5);
  }, [genres]);

  if (!open) {
    return null;
  }

  const trimmedIdea = normalizeNfc(ideaInput).trim();
  const canStart = trimmedIdea.length >= 10 && online;
  const isRegenBusy =
    pendingRegenTarget !== null &&
    (sectionGen.status === 'connecting' || sectionGen.status === 'streaming');

  const handlePasteIdea = async () => {
    if (!navigator.clipboard?.readText) {
      showToast('Trình duyệt không hỗ trợ dán tự động. Hãy chạm giữ ô nhập để dán.', 'info');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('Bộ nhớ tạm đang trống.', 'info');
        return;
      }
      setIdeaInput((prev) =>
        normalizeNfc(prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()).slice(
          0,
          4000
        )
      );
      showToast('Đã dán nội dung từ bộ nhớ tạm.', 'success');
    } catch {
      showToast('Chưa được phép đọc bộ nhớ tạm. Hãy chạm giữ ô nhập để dán.', 'warning');
    }
  };

  const handleToggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('Trình duyệt chưa hỗ trợ nhập liệu bằng giọng nói.', 'info');
      return;
    }
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'vi-VN';
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.isFinal && result[0]?.transcript) {
            finalChunk += `${result[0].transcript} `;
          }
        }
        const cleaned = normalizeNfc(finalChunk).trim();
        if (cleaned) {
          setIdeaInput((prev) =>
            normalizeNfc(prev.trim() ? `${prev.trim()} ${cleaned}` : cleaned).slice(
              0,
              4000
            )
          );
        }
      };

      recognition.onerror = () => {
        setIsRecording(false);
        showToast('Không ghi âm được giọng nói. Vui lòng kiểm tra quyền micro.', 'warning');
      };

      recognition.onend = () => {
        setIsRecording(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsRecording(true);
      recognition.start();
    } catch {
      setIsRecording(false);
      showToast('Không khởi động được nhận dạng giọng nói.', 'warning');
    }
  };

  const handleStartWorkflow = async () => {
    if (!online) {
      showToast('Đang ngoại tuyến. Cần kết nối mạng để AI viết bài.', 'warning');
      return;
    }
    if (trimmedIdea.length < 10) {
      showToast('Hãy nhập ít nhất 10 ký tự ý tưởng thô trước khi bắt đầu.', 'warning');
      return;
    }

    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('streaming');
    setStreamError(null);
    setStreamErrorRetryable(true);
    setActiveStep('outline');
    setCompletedSteps([]);
    setWorkflowState('idea');
    setOutlineData(null);
    setOutlineMarkdown('');
    setDraftPreview('');
    setPolishData(null);
    setFinalTitle(normalizeNfc(titleInput).trim());
    setFinalText('');
    setMetadataData(null);
    setAiHistory([]);
    setIsEditingText(false);
    setIsEditingOutline(false);
    setRegenOpen(false);
    setSelectedParagraphIdx(null);
    setParagraphNote('');
    setParagraphError(null);
    setParagraphUndoText(null);
    setReviewTab('polished');

    onSyncProgress({
      idea: trimmedIdea,
      title: normalizeNfc(titleInput).trim(),
      genreId,
      styleId,
      workflowState: 'idea',
      aiHistory: [],
    });

    await runCreateWorkflowStream(
      {
        contentId,
        idea: trimmedIdea,
        title: normalizeNfc(titleInput).trim() || undefined,
        genreId,
        styleId,
        targetLength: selectedLength.value,
        profile,
        glossary,
        pronunciation,
      },
      {
        onMeta: (info) => {
          setWorkflowState(info.workflowState);
        },
        onCandidate: (cand) => {
          setActiveModel(cand.model || null);
          setActiveKeySlot(cand.keySlot);
        },
        onStepStart: (evt) => {
          setActiveStep(evt.step);
          setWorkflowState(evt.workflowState);
        },
        onStepComplete: (evt) => {
          setCompletedSteps((prev) =>
            prev.includes(evt.step) ? prev : [...prev, evt.step]
          );
          setWorkflowState(evt.workflowState);
          setAiHistory(evt.aiHistory);
          if (evt.model) setActiveModel(evt.model);
          if (evt.keySlot !== undefined) setActiveKeySlot(evt.keySlot);

          if (evt.step === 'outline' && evt.data && typeof evt.data === 'object') {
            const parsed = evt.data as WorkflowOutlineData;
            const md = formatOutlineDataToMarkdown(parsed);
            setOutlineData(parsed);
            setOutlineMarkdown(md);
            if (parsed.suggestedTitle) {
              setFinalTitle((prev) => prev || normalizeNfc(parsed.suggestedTitle));
            }
            onSyncProgress({
              title: normalizeNfc(parsed.suggestedTitle || titleInput),
              outline: md,
              workflowState: 'outline',
              aiHistory: evt.aiHistory,
            });
          } else if (
            evt.step === 'draft' &&
            evt.data &&
            typeof evt.data === 'object'
          ) {
            const parsed = evt.data as WorkflowDraftData;
            const md = formatDraftDataToMarkdown(parsed);
            setDraftPreview(md);
            if (parsed.title) {
              setFinalTitle(normalizeNfc(parsed.title));
            }
            onSyncProgress({
              title: normalizeNfc(parsed.title || finalTitle),
              text: md,
              workflowState: 'draft',
              aiHistory: evt.aiHistory,
            });
          } else if (
            evt.step === 'polish' &&
            evt.data &&
            typeof evt.data === 'object'
          ) {
            const parsed = evt.data as WorkflowPolishData;
            const text = normalizeNfc(parsed.polishedText || '');
            setPolishData(parsed);
            setFinalText(text);
            if (parsed.polishedTitle) {
              setFinalTitle(normalizeNfc(parsed.polishedTitle));
            }
            onSyncProgress({
              title: normalizeNfc(parsed.polishedTitle || finalTitle),
              text,
              workflowState: 'polished',
              aiHistory: evt.aiHistory,
            });
          } else if (
            evt.step === 'metadata' &&
            evt.data &&
            typeof evt.data === 'object'
          ) {
            const parsed = evt.data as WorkflowMetadataData;
            setMetadataData(parsed);
            if (parsed.title) {
              setFinalTitle(normalizeNfc(parsed.title));
            }
            onSyncProgress({
              title: normalizeNfc(parsed.title || finalTitle),
              workflowState: 'podcastReady',
              aiHistory: evt.aiHistory,
            });
          }
        },
        onDone: (evt) => {
          setActiveStep(null);
          setWorkflowState(evt.workflowState);
          setAiHistory(evt.aiHistory);
          if (evt.fullText) setFinalText(evt.fullText);
          if (evt.title) setFinalTitle(evt.title);
          if (evt.model) setActiveModel(evt.model);
          if (evt.keySlot !== undefined) setActiveKeySlot(evt.keySlot);
          setPhase('review');
          onSyncProgress({
            title: evt.title || finalTitle,
            outline: outlineMarkdown || undefined,
            text: evt.fullText || finalText,
            workflowState: evt.workflowState,
            aiHistory: evt.aiHistory,
          });
          showToast('AI đã hoàn tất bài viết 4 bước!', 'success');
        },
        onError: (err) => {
          setActiveStep(null);
          const friendlyMsg = formatWorkflowErrorVi(err.message, err.code);
          setStreamError(friendlyMsg);
          setStreamErrorRetryable(err.retryable);
          if (err.aiHistory && err.aiHistory.length > 0) {
            setAiHistory(err.aiHistory);
          }
          showToast(friendlyMsg, 'error');
        },
      },
      controller.signal
    );

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setActiveStep(null);
    if (finalText.trim() || outlineMarkdown.trim()) {
      setPhase('review');
      showToast('Đã dừng luồng tạo. Phần đã hoàn thành vẫn được giữ lại.', 'info');
    } else {
      setPhase('input');
      showToast('Đã dừng tạo bài viết.', 'info');
    }
  };

  const handleAccept = () => {
    const cleanTitle = normalizeNfc(finalTitle || titleInput).trim();
    const cleanText = normalizeNfc(activeDraftText).trim();
    setWorkflowState('podcastReady');
    onAcceptResult({
      title: cleanTitle,
      idea: trimmedIdea,
      genreId,
      styleId,
      outline: outlineMarkdown,
      text: cleanText,
      workflowState: 'podcastReady',
      aiHistory,
      summary: metadataData?.summary,
      tags: metadataData?.tags,
    });
    showToast('Đã chấp nhận bài viết và đánh dấu sẵn sàng Podcast.', 'success');
    onClose();
  };

  const handleRewriteParagraphInline = (
    idx: number,
    targetParagraph: string,
    instruction: string
  ) => {
    if (!online) {
      showToast('Đang ngoại tuyến. Cần kết nối mạng để AI viết lại đoạn.', 'warning');
      return;
    }
    const cleanTarget = normalizeNfc(targetParagraph).trim();
    if (!cleanTarget) {
      showToast('Không tìm thấy nội dung đoạn văn cần viết lại.', 'warning');
      return;
    }
    setParagraphError(null);
    setPendingRegenTarget(`paragraph:${idx}`);
    setSelectedParagraphIdx(idx);
    void startTextGeneration({
      contentId,
      task: 'section',
      title: normalizeNfc(finalTitle || titleInput),
      idea: trimmedIdea,
      genreId,
      styleId,
      outline: outlineMarkdown,
      currentText: activeDraftText,
      target: cleanTarget,
      note: normalizeNfc(instruction).trim() || undefined,
      profile,
      glossary,
      mode: 'replace',
    });
  };

  const handleStartRegenPart = () => {
    if (!online) {
      showToast('Đang ngoại tuyến. Cần kết nối mạng để tạo lại.', 'warning');
      return;
    }
    const noteClean = normalizeNfc(regenNote).trim() || undefined;
    setPendingRegenTarget(regenTarget);

    if (regenTarget === 'outline') {
      void startTextGeneration({
        contentId,
        task: 'outline',
        title: normalizeNfc(finalTitle || titleInput),
        idea: trimmedIdea,
        genreId,
        styleId,
        outline: outlineMarkdown,
        note: noteClean,
        profile,
        glossary,
        mode: 'replace',
      });
    } else if (regenTarget === 'draft') {
      void startTextGeneration({
        contentId,
        task: 'draft',
        title: normalizeNfc(finalTitle || titleInput),
        idea: trimmedIdea,
        genreId,
        styleId,
        outline: outlineMarkdown,
        currentText: finalText,
        note: noteClean,
        profile,
        glossary,
        mode: 'replace',
      });
    } else {
      const idx = Number(regenTarget.split(':')[1] ?? '0');
      const targetParagraph = paragraphs[idx] ?? '';
      if (!targetParagraph) {
        setPendingRegenTarget(null);
        showToast('Không tìm thấy đoạn văn cần tạo lại.', 'warning');
        return;
      }
      void startTextGeneration({
        contentId,
        task: 'section',
        title: normalizeNfc(finalTitle || titleInput),
        idea: trimmedIdea,
        genreId,
        styleId,
        outline: outlineMarkdown,
        currentText: finalText,
        target: targetParagraph,
        note: noteClean,
        profile,
        glossary,
        mode: 'replace',
      });
    }
  };

  const currentStateIdx = WORKFLOW_STATE_META[workflowState].index;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55"
      role="dialog"
      aria-modal="true"
      aria-label="Tạo bài mới với AI"
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          phase !== 'streaming' &&
          !isRegenBusy
        ) {
          onClose();
        }
      }}
    >
      <div className="w-full h-[100dvh] md:h-auto md:max-h-[90dvh] md:max-w-2xl bg-[var(--bg-page)] md:rounded-[16px] shadow-2xl flex flex-col overflow-hidden overflow-x-hidden pb-[env(safe-area-inset-bottom,0px)]">
        {/* Sticky top header with workflowState stepper */}
        <header className="shrink-0 bg-[#245C36] dark:bg-[#193F25] text-white px-4 py-3 space-y-2 border-b border-black/10">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-[#E8B931] shrink-0" aria-hidden="true" />
              <h2 className="font-article-title text-lg font-bold leading-tight truncate">
                Tạo bài mới
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-medium whitespace-nowrap shrink-0">
                {WORKFLOW_STATE_META[workflowState].shortLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (phase === 'streaming') {
                  handleStopStream();
                } else {
                  onClose();
                }
              }}
              aria-label="Đóng màn hình tạo mới"
              className="min-w-[44px] min-h-[44px] -mr-1.5 flex items-center justify-center rounded-[10px] text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Compact mobile-first workflowState bar */}
          <div
            aria-label="Tiến độ bài viết"
            className="grid grid-cols-5 gap-1 pt-0.5"
          >
            {WORKFLOW_STATES.map((st, idx) => {
              const meta = WORKFLOW_STATE_META[st];
              const done = idx < currentStateIdx || workflowState === 'podcastReady';
              const active = idx === currentStateIdx;
              return (
                <div key={st} className="min-w-0 flex flex-col gap-1">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      active
                        ? 'bg-[#E8B931]'
                        : done
                          ? 'bg-[#3A8C55]'
                          : 'bg-white/25'
                    }`}
                  />
                  <span
                    className={`text-[10px] leading-tight pb-0.5 truncate ${
                      active
                        ? 'text-[#E8B931] font-semibold'
                        : done
                          ? 'text-white/95'
                          : 'text-white/60'
                    }`}
                  >
                    {meta.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </header>

        {/* Scrollable progressive body */}
        <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 md:p-5 space-y-3">
          {phase === 'input' ? (
            <>
              {/* Idea input card */}
              <section className="card-surface p-3 md:p-4 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="quick-create-idea"
                    className="text-sm font-semibold text-[var(--color-ink)]"
                  >
                    Ý tưởng thô
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handlePasteIdea()}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer whitespace-nowrap"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                      <span>Dán</span>
                    </button>
                    {speechSupported ? (
                      <button
                        type="button"
                        onClick={handleToggleVoice}
                        aria-pressed={isRecording}
                        className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          isRecording
                            ? 'bg-[#B42A1B] border-[#B42A1B] text-white'
                            : 'bg-[var(--bg-card)] border-[var(--color-hairline)] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        {isRecording ? (
                          <>
                            <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Đang nghe…</span>
                          </>
                        ) : (
                          <>
                            <Mic className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                            <span>Nói</span>
                          </>
                        )}
                      </button>
                    ) : null}
                  </div>
                </div>

                <textarea
                  id="quick-create-idea"
                  rows={3}
                  maxLength={4000}
                  value={ideaInput}
                  onChange={(e) => setIdeaInput(e.target.value)}
                  placeholder="Kể ngắn gọn: ai làm gì, ở đâu, khi nào, chi tiết thật bạn nhớ nhất… (tối thiểu 10 ký tự)"
                  className="w-full px-3 py-2.5 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] leading-relaxed focus:outline-2 focus:outline-[#245C36] resize-y"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowOptionalTitle((prev) => !prev)}
                    className="text-[#20404A] dark:text-[#98C8D4] font-medium hover:underline cursor-pointer"
                  >
                    {showOptionalTitle ? 'Ẩn tiêu đề dự kiến' : '+ Thêm tiêu đề dự kiến'}
                  </button>
                  <span
                    className={`tabular-nums ${
                      trimmedIdea.length > 0 && trimmedIdea.length < 10
                        ? 'text-[#B42A1B] dark:text-[#FF8A7A] font-medium'
                        : 'text-[var(--color-muted)]'
                    }`}
                  >
                    {ideaInput.length}/4.000
                  </span>
                </div>

                {showOptionalTitle ? (
                  <input
                    type="text"
                    maxLength={300}
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Tiêu đề gợi ý (có thể để trống)"
                    className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] font-article-title focus:outline-2 focus:outline-[#245C36]"
                  />
                ) : null}
              </section>

              {/* Quick Genre + Style + Length selector card */}
              <section className="card-surface p-3 md:p-4 space-y-3 min-w-0">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="quick-genre-select"
                      className="text-sm font-semibold text-[var(--color-ink)]"
                    >
                      Thể loại
                    </label>
                    <span className="text-xs text-[var(--color-muted)] truncate">
                      {selectedGenre?.groupName ?? ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickGenres.map((genre) => (
                      <Chip
                        key={genre.id}
                        label={genre.name}
                        colorIndex={genre.colorIndex}
                        selected={genreId === genre.id}
                        onClick={() => setGenreId(genre.id)}
                        className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
                      />
                    ))}
                  </div>
                  <select
                    id="quick-genre-select"
                    value={genreId}
                    onChange={(e) => setGenreId(e.target.value)}
                    aria-label="Chọn tất cả thể loại"
                    className="w-full min-h-[44px] px-3 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                  >
                    {genres.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.groupName} — {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--color-hairline)] min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-ink)]">Giọng điệu</p>
                  <div className="flex flex-wrap gap-1.5">
                    {styles.map((style) => (
                      <Chip
                        key={style.id}
                        label={style.name}
                        colorIndex={style.colorIndex}
                        selected={styleId === style.id}
                        onClick={() => setStyleId(style.id)}
                        className="!min-h-[38px] !px-3 !py-1.5 !text-xs"
                      />
                    ))}
                  </div>
                  {selectedStyle?.soul ? (
                    <p className="text-xs text-[var(--color-muted)] bg-[var(--bg-subtle)] px-3 py-2 rounded-[10px] break-words">
                      <strong>{selectedStyle.code}:</strong> {selectedStyle.soul}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--color-hairline)] min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-ink)]">Độ dài mục tiêu</p>
                  <div className="grid grid-cols-3 gap-2">
                    {WORKFLOW_LENGTH_OPTIONS.map((opt) => {
                      const active = lengthId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLengthId(opt.id)}
                          aria-pressed={active}
                          className={`min-h-[44px] px-2 py-2 rounded-[12px] border text-center transition-colors cursor-pointer min-w-0 ${
                            active
                              ? 'bg-[#245C36] dark:bg-[#3A8C55] border-[#245C36] text-white'
                              : 'bg-[var(--bg-card)] border-[var(--color-hairline)] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <span className="block text-sm font-semibold truncate">
                            {opt.label}
                          </span>
                          <span
                            className={`block text-[11px] truncate ${
                              active ? 'text-white/85' : 'text-[var(--color-muted)]'
                            }`}
                          >
                            {opt.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </>
          ) : null}

          {phase === 'streaming' ? (
            <div className="space-y-3 min-w-0">
              {/* Live 4-step progress card */}
              <section className="card-surface p-3.5 md:p-4 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--color-ink)]">
                    {streamError ? 'Quá trình tạm dừng' : 'AI đang xử lý theo 4 bước…'}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tabular-nums text-[#245C36] dark:text-[#7CD196]">
                      {progressPercent}%
                    </span>
                    {activeKeySlot !== null ? (
                      <KeySlotChip keySlot={activeKeySlot} />
                    ) : null}
                  </div>
                </div>

                {/* Smooth linear progress bar */}
                <div
                  role="progressbar"
                  aria-label="Tiến độ tạo bài viết AI"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercent}
                  className="h-2 w-full rounded-full bg-[#245C36]/15 overflow-hidden"
                >
                  <div
                    style={{ width: `${progressPercent}%` }}
                    className={`h-full rounded-full transition-all duration-500 ${
                      streamError
                        ? 'bg-[#B42A1B]'
                        : progressPercent >= 100
                          ? 'bg-[#245C36]'
                          : 'bg-[#245C36] dark:bg-[#3A8C55]'
                    }`}
                  />
                </div>

                <ul className="space-y-2">
                  {ORDERED_STEPS.map((stepId, idx) => {
                    const isDone = completedSteps.includes(stepId);
                    const isActive = activeStep === stepId && !streamError;
                    return (
                      <li
                        key={stepId}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-sm min-w-0 ${
                          isActive
                            ? 'bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196] font-semibold'
                            : isDone
                              ? 'bg-[#245C36]/10 text-[var(--color-ink)]'
                              : 'bg-[var(--bg-card)] border border-[var(--color-hairline)] text-[var(--color-muted)]'
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2
                            className="w-4 h-4 text-[#245C36] dark:text-[#7CD196] shrink-0"
                            aria-hidden="true"
                          />
                        ) : isActive ? (
                          <Loader2
                            className="w-4 h-4 text-[#245C36] dark:text-[#7CD196] animate-spin shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-[var(--color-hairline)] text-[10px] flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate">
                          {WORKFLOW_STEP_LABELS[stepId]}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                {activeModel ? (
                  <p className="text-[11px] text-[var(--color-muted)] truncate">
                    Mô hình: <span className="font-medium">{activeModel}</span>
                    {glossary.length > 0
                      ? ` · Đã nạp ${glossary.length} thuật ngữ`
                      : ''}
                  </p>
                ) : null}
              </section>

              {streamError ? (
                <section className="card-surface p-4 border border-[#B42A1B]/40 bg-[#B42A1B]/5 space-y-3">
                  <div className="flex items-start gap-2.5 text-sm text-[var(--color-ink)]">
                    <AlertTriangle
                      className="w-5 h-5 text-[#B42A1B] dark:text-[#FF8A7A] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="break-words">{streamError}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPhase('input');
                        setStreamError(null);
                      }}
                    >
                      Sửa ý tưởng
                    </Button>
                    {streamErrorRetryable ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleStartWorkflow()}
                      >
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        Thử lại
                      </Button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* Real-time progressive previews */}
              {outlineData ? (
                <section className="card-surface p-3.5 md:p-4 space-y-2 min-w-0">
                  <p className="text-xs font-semibold text-[#245C36] dark:text-[#7CD196] uppercase tracking-wide">
                    1 · Dàn ý đã tạo
                  </p>
                  <h3 className="font-article-title text-lg font-bold text-[var(--color-ink)] break-words">
                    {outlineData.suggestedTitle}
                  </h3>
                  <p className="text-xs text-[var(--color-muted)] italic break-words">
                    {outlineData.nuclearSentence}
                  </p>
                  <ol className="space-y-1.5 text-sm text-[var(--color-ink)] pl-4 list-decimal">
                    {outlineData.sections.map((sec, idx) => (
                      <li key={idx} className="break-words">
                        <span className="font-semibold">{sec.heading}</span>
                        {sec.purpose ? (
                          <span className="text-[var(--color-muted)]"> — {sec.purpose}</span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {finalText || draftPreview ? (
                <section className="card-surface p-3.5 md:p-4 space-y-2 min-w-0">
                  <p className="text-xs font-semibold text-[#245C36] dark:text-[#7CD196] uppercase tracking-wide">
                    {finalText ? '3 · Bản đã chau chuốt' : '2 · Bản thảo đang hoàn thiện'}
                  </p>
                  <div className="article-body text-sm text-[var(--color-ink)] whitespace-pre-wrap break-words line-clamp-[14]">
                    {finalText || draftPreview}
                  </div>
                </section>
              ) : null}
            </div>
          ) : null}

          {phase === 'review' ? (
            <div className="space-y-3 min-w-0">
              {/* Metadata summary banner */}
              <section className="card-surface p-3.5 md:p-4 space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>{WORKFLOW_STATE_META[workflowState].label}</span>
                  </span>
                  <span className="text-xs text-[var(--color-muted)] tabular-nums">
                    {wordCount} từ · {paragraphs.length} đoạn
                  </span>
                </div>

                {isEditingText ? (
                  <input
                    type="text"
                    maxLength={300}
                    value={finalTitle}
                    onChange={(e) => setFinalTitle(e.target.value)}
                    aria-label="Chỉnh tiêu đề bài viết"
                    className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[#245C36] bg-[var(--bg-card)] font-article-title text-lg font-bold text-[var(--color-ink)]"
                  />
                ) : (
                  <h3 className="font-article-title text-xl font-bold text-[var(--color-ink)] leading-snug break-words">
                    {finalTitle || titleInput || 'Bài viết mới'}
                  </h3>
                )}

                {metadataData?.summary ? (
                  <p className="text-xs text-[var(--color-muted)] leading-relaxed break-words">
                    {metadataData.summary}
                  </p>
                ) : null}

                {metadataData?.tags && metadataData.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {metadataData.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196] text-[11px] font-medium"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                ) : null}

                {/* Estimated TTS call count when converting to Podcast */}
                {ttsEstimate.calls > 0 ? (
                  <div className="flex items-start gap-1.5 pt-2 border-t border-[var(--color-hairline)] text-xs text-[var(--color-ink)] min-w-0">
                    <Volume2
                      className="w-3.5 h-3.5 text-[#20404A] dark:text-[#98C8D4] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 leading-relaxed break-words">
                      Nếu chuyển sang Podcast: dự kiến{' '}
                      <strong className="text-[#20404A] dark:text-[#98C8D4] tabular-nums">
                        {ttsEstimate.calls} lượt TTS
                      </strong>{' '}
                      <span className="text-[var(--color-muted)] tabular-nums">
                        ({ttsEstimate.chars.toLocaleString('vi-VN')} ký tự)
                      </span>
                    </span>
                  </div>
                ) : null}
              </section>

              <Segmented
                ariaLabel="Xem kết quả theo phần"
                value={reviewTab}
                onChange={setReviewTab}
                options={[
                  { value: 'polished', label: 'Bản viết' },
                  { value: 'outline', label: 'Dàn ý' },
                  { value: 'critique', label: 'Tự soát' },
                ]}
              />

              {/* Review tab contents */}
              {reviewTab === 'polished' ? (
                <section className="card-surface p-3.5 md:p-4 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--color-muted)]">
                      Nội dung hoàn thiện
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingText) {
                            onSyncProgress({
                              title: finalTitle,
                              text: finalText,
                              workflowState,
                              aiHistory,
                            });
                          }
                          setIsEditingText((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                        <span>{isEditingText ? 'Xong' : 'Chỉnh sửa nhẹ'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRegenOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[#20404A]/40 bg-[#20404A]/5 text-xs font-semibold text-[#20404A] dark:text-[#98C8D4] hover:bg-[#20404A]/10 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tạo lại phần…</span>
                      </button>
                      {paragraphUndoText !== null && !isEditingText ? (
                        <button
                          type="button"
                          onClick={() => {
                            const restored = paragraphUndoText;
                            setParagraphUndoText(null);
                            setFinalText(restored);
                            onSyncProgress({
                              text: restored,
                              workflowState,
                              aiHistory,
                            });
                            showToast('Đã hoàn tác đoạn vừa sửa.', 'info');
                          }}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs font-medium text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hoàn tác</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {regenOpen ? (
                    <div className="p-3 rounded-[12px] bg-[var(--bg-subtle)] border border-[#245C36]/25 space-y-2.5 min-w-0">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[var(--color-ink)]">
                          Chọn phần cần AI viết lại
                        </span>
                        <select
                          value={regenTarget}
                          onChange={(e) =>
                            setRegenTarget(e.target.value as RegenTarget)
                          }
                          className="w-full min-h-[44px] px-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)]"
                        >
                          <option value="outline">Dàn ý toàn bài</option>
                          <option value="draft">Viết lại toàn bài</option>
                          {paragraphs.map((p, idx) => (
                            <option key={idx} value={`paragraph:${idx}`}>
                              Đoạn {idx + 1}: {p.slice(0, 42)}…
                            </option>
                          ))}
                        </select>
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={regenNote}
                        onChange={(e) => setRegenNote(e.target.value)}
                        placeholder="Ghi chú thêm (ví dụ: ngắn gọn hơn, ấm hơn…)"
                        className="w-full min-h-[44px] px-3 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)]"
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (isRegenBusy) {
                              void stopGeneration();
                            }
                            setRegenOpen(false);
                          }}
                        >
                          Hủy
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={isRegenBusy}
                          onClick={handleStartRegenPart}
                        >
                          <RefreshCw className="w-4 h-4" aria-hidden="true" />
                          Tạo lại
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {isEditingText ? (
                    <textarea
                      rows={12}
                      value={finalText}
                      onChange={(e) => setFinalText(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-[12px] border border-[#245C36] bg-[var(--bg-card)] text-[var(--color-ink)] article-body focus:outline-2 focus:outline-[#245C36]"
                    />
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-[var(--color-muted)]">
                        Chạm vào bất kỳ đoạn văn nào để yêu cầu AI viết lại ngay tại chỗ.
                      </p>
                      <div className="article-body text-[15px] text-[var(--color-ink)] space-y-2 break-words">
                        {paragraphs.map((paragraph, idx) => {
                          const isSelected = selectedParagraphIdx === idx;
                          const isStreamingThis =
                            pendingRegenTarget === `paragraph:${idx}` &&
                            (sectionGen.status === 'connecting' ||
                              sectionGen.status === 'streaming');
                          const liveDisplay = isStreamingThis
                            ? normalizeNfc(sectionGen.streamText).trim()
                            : '';

                          return (
                            <div key={`${idx}-${paragraph.slice(0, 10)}`}>
                              <button
                                type="button"
                                disabled={isRegenBusy && !isStreamingThis}
                                onClick={() => {
                                  if (isStreamingThis) return;
                                  setParagraphError(null);
                                  setSelectedParagraphIdx(
                                    isSelected ? null : idx
                                  );
                                }}
                                aria-pressed={isSelected}
                                className={`w-full text-left p-2.5 rounded-[10px] transition-colors cursor-pointer ${
                                  isStreamingThis
                                    ? 'bg-[var(--bg-subtle)] ring-2 ring-[#245C36]'
                                    : isSelected
                                      ? 'bg-[var(--bg-subtle)] ring-2 ring-[#245C36]/80'
                                      : 'hover:bg-[var(--bg-subtle)] border border-transparent hover:border-[#245C36]/20'
                                }`}
                              >
                                {isStreamingThis ? (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
                                      <span className="inline-flex items-center gap-1.5">
                                        <Loader2
                                          className="w-3.5 h-3.5 animate-spin shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>
                                          {liveDisplay
                                            ? `Đang viết lại đoạn ${idx + 1}…`
                                            : `Đang kết nối AI cho đoạn ${idx + 1}…`}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="whitespace-pre-wrap break-words text-[var(--color-ink)]">
                                      {liveDisplay || paragraph}
                                      <span
                                        className="inline-block w-2 h-4 bg-[#245C36] dark:bg-[#3A8C55] animate-pulse ml-1 align-middle"
                                        aria-hidden="true"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-2 [&>h1]:font-article-title [&>h1]:text-xl [&>h1]:font-bold [&>h2]:font-article-title [&>h2]:text-lg [&>h2]:font-bold [&>h3]:font-semibold [&>ul]:list-disc [&>ul]:pl-5 [&>ol]:list-decimal [&>ol]:pl-5">
                                    <ReactMarkdown>{paragraph}</ReactMarkdown>
                                  </div>
                                )}
                              </button>

                              {isSelected ? (
                                <div className="mt-2 p-3 rounded-[12px] bg-[var(--bg-subtle)] border border-[#245C36]/30 space-y-2 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
                                      AI viết lại đoạn #{idx + 1}
                                    </p>
                                    {isStreamingThis ? (
                                      <button
                                        type="button"
                                        onClick={() => void stopGeneration()}
                                        className="text-xs font-semibold text-[#B42A1B] dark:text-[#FF8A7A] hover:underline cursor-pointer"
                                      >
                                        Dừng
                                      </button>
                                    ) : null}
                                  </div>

                                  {paragraphError ? (
                                    <p
                                      role="alert"
                                      className="text-xs text-[#B42A1B] dark:text-[#FF8A7A] bg-[#B42A1B]/10 px-2.5 py-2 rounded-[8px] break-words"
                                    >
                                      {paragraphError}
                                    </p>
                                  ) : null}

                                  <div className="flex flex-col sm:flex-row gap-2">
                                    <input
                                      type="text"
                                      maxLength={300}
                                      value={paragraphNote}
                                      onChange={(e) =>
                                        setParagraphNote(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (
                                          e.key === 'Enter' &&
                                          !isRegenBusy &&
                                          online
                                        ) {
                                          e.preventDefault();
                                          handleRewriteParagraphInline(
                                            idx,
                                            paragraph,
                                            paragraphNote
                                          );
                                        }
                                      }}
                                      placeholder="AI viết lại đoạn này với chỉ dẫn…"
                                      aria-label={`Chỉ dẫn AI viết lại đoạn ${idx + 1}`}
                                      disabled={isStreamingThis}
                                      className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] text-sm focus:outline-2 focus:outline-[#245C36]"
                                    />
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      loading={isStreamingThis}
                                      disabled={!online || (isRegenBusy && !isStreamingThis)}
                                      onClick={() =>
                                        handleRewriteParagraphInline(
                                          idx,
                                          paragraph,
                                          paragraphNote
                                        )
                                      }
                                      className="min-h-[44px] shrink-0"
                                    >
                                      <Wand2 className="w-4 h-4" aria-hidden="true" />
                                      <span>Viết lại</span>
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              ) : null}

              {reviewTab === 'outline' ? (
                <section className="card-surface p-3.5 md:p-4 space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--color-muted)]">
                      Dàn ý mạch bài
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingOutline) {
                          onSyncProgress({
                            outline: outlineMarkdown,
                            workflowState,
                            aiHistory,
                          });
                        }
                        setIsEditingOutline((prev) => !prev);
                      }}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                      <span>{isEditingOutline ? 'Xong' : 'Sửa dàn ý'}</span>
                    </button>
                  </div>
                  {isEditingOutline ? (
                    <textarea
                      rows={10}
                      value={outlineMarkdown}
                      onChange={(e) => setOutlineMarkdown(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-[12px] border border-[#245C36] bg-[var(--bg-card)] text-[var(--color-ink)] text-sm leading-relaxed"
                    />
                  ) : (
                    <div className="text-sm text-[var(--color-ink)] space-y-2 break-words [&>h1]:font-article-title [&>h1]:text-base [&>h1]:font-bold [&>h2]:text-sm [&>h2]:font-semibold [&>h3]:font-semibold [&>ul]:list-disc [&>ul]:pl-5">
                      <ReactMarkdown>{outlineMarkdown || 'Chưa có dàn ý.'}</ReactMarkdown>
                    </div>
                  )}
                </section>
              ) : null}

              {reviewTab === 'critique' ? (
                <section className="card-surface p-3.5 md:p-4 space-y-3 min-w-0">
                  {polishData?.critique && polishData.critique.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
                        Nhận xét tự biên tập
                      </p>
                      <ul className="space-y-1.5 text-sm text-[var(--color-ink)] list-disc pl-5">
                        {polishData.critique.map((item, idx) => (
                          <li key={idx} className="break-words">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {polishData?.changesMade && polishData.changesMade.length > 0 ? (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--color-hairline)]">
                      <p className="text-xs font-semibold text-[#20404A] dark:text-[#98C8D4]">
                        Điểm đã chau chuốt
                      </p>
                      <ul className="space-y-1.5 text-sm text-[var(--color-ink)] list-disc pl-5">
                        {polishData.changesMade.map((item, idx) => (
                          <li key={idx} className="break-words">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {metadataData?.podcastSuggestions ? (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--color-hairline)]">
                      <p className="text-xs font-semibold text-[var(--color-ink)]">
                        Gợi ý chuyển thể Podcast (
                        {metadataData.podcastSuggestions.format === 'dialogue'
                          ? 'Đối thoại'
                          : 'Độc thoại'}
                        )
                      </p>
                      {metadataData.podcastSuggestions.suggestedVoice ? (
                        <p className="text-xs text-[var(--color-muted)]">
                          Giọng gợi ý: {metadataData.podcastSuggestions.suggestedVoice}
                        </p>
                      ) : null}
                      <ul className="space-y-1 text-xs text-[var(--color-ink)]">
                        {metadataData.podcastSuggestions.suggestedSegments.map(
                          (seg, idx) => (
                            <li key={idx} className="break-words">
                              <strong>{seg.speaker}:</strong> {seg.description}
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                  ) : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Sticky bottom CTA bar */}
        <footer className="shrink-0 bg-[var(--bg-card)] border-t border-[var(--color-hairline)] px-4 py-3 flex flex-col gap-2 shadow-[0_-4px_16px_rgba(27,36,30,0.06)]">
          {phase === 'input' ? (
            <Button
              variant="primary"
              disabled={!canStart}
              onClick={() => void handleStartWorkflow()}
              className="w-full min-h-[52px] text-[15px] font-bold shadow-sm"
            >
              <Sparkles className="w-5 h-5 text-[#E8B931]" aria-hidden="true" />
              <span>AI viết giúp tôi</span>
            </Button>
          ) : null}

          {phase === 'streaming' ? (
            streamError ? (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setPhase('input');
                    setStreamError(null);
                  }}
                  className="w-full min-h-[48px]"
                >
                  Sửa ý tưởng
                </Button>
                {streamErrorRetryable ? (
                  <Button
                    variant="primary"
                    onClick={() => void handleStartWorkflow()}
                    className="w-full min-h-[48px]"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Thử lại</span>
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    onClick={onClose}
                    className="w-full min-h-[48px]"
                  >
                    Đóng
                  </Button>
                )}
              </div>
            ) : (
              <Button
                variant="danger"
                onClick={handleStopStream}
                className="w-full min-h-[48px]"
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                <span>Dừng tạo</span>
              </Button>
            )
          ) : null}

          {phase === 'review' ? (
            <div className="flex items-stretch gap-2 min-w-0">
              <Button
                variant="ghost"
                onClick={() => {
                  setPhase('input');
                  setIsEditingText(false);
                  setIsEditingOutline(false);
                  setRegenOpen(false);
                  setSelectedParagraphIdx(null);
                  setParagraphError(null);
                }}
                className="shrink-0 min-h-[48px] !px-3"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Viết lại</span>
              </Button>
              <Button
                variant="primary"
                onClick={handleAccept}
                className="flex-1 min-w-0 min-h-[52px] !px-3 !py-2 !gap-1.5 !whitespace-normal !leading-tight text-[13px] sm:text-sm text-center font-bold shadow-sm"
              >
                <Check className="w-4 h-4 text-[#E8B931] shrink-0" aria-hidden="true" />
                <span className="break-words">Chấp nhận &amp; sẵn sàng Podcast</span>
              </Button>
            </div>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
