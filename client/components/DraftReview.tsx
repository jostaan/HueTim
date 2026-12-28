import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Markdown from 'react-markdown';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCopy,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  parseDialogueScript,
  type CastOverrideSetting,
} from '../../shared/scriptDialogue.ts';
import {
  ARTICLE_FONT_SIZES,
  DEFAULT_ARTICLE_FONT_SIZE,
  STORAGE_KEYS,
} from '../config/app.ts';
import type { TtsVoiceItem } from '../services/api.ts';
import type { ContentStage } from '../services/store.ts';
import type { GenerationState } from '../services/generationStore.ts';
import {
  addOutlineItem,
  countVietnameseWords,
  deleteOutlineItem,
  moveOutlineItem,
  parseOutlineSections,
  replaceDraftParagraph,
  splitDraftParagraphs,
} from '../utils/draftUtils.ts';
import { CastManager, DialogueScriptPreview } from './CastManager.tsx';
import { ExpressionToolbar } from './ExpressionToolbar.tsx';
import { BottomSheet } from './ui/BottomSheet.tsx';
import { Button } from './ui/Button.tsx';
import { Card } from './ui/Card.tsx';
import { KeySlotChip } from './ui/Chip.tsx';
import { Segmented } from './ui/Segmented.tsx';

export interface DraftReviewProps {
  mode?: 'article' | 'podcast';
  stage: ContentStage;
  onSelectStage: (stage: ContentStage) => void;
  ideaContent: ReactNode;
  outline: string;
  outlineCandidate?: string;
  onChangeOutline: (value: string) => void;
  onAcceptOutlineCandidate: () => void;
  onDiscardOutlineCandidate: () => void;
  text: string;
  textCandidate?: string;
  onChangeText: (value: string) => void;
  onAcceptTextCandidate: () => void;
  onDiscardTextCandidate: () => void;
  canUndo: boolean;
  onUndo: () => void;
  generation: GenerationState;
  isCurrentDocStreaming: boolean;
  onGenerateOutline: (note?: string) => void;
  onGenerateDraft: (note?: string) => void;
  onRewriteSection: (targetParagraph: string, paragraphIndex: number, note?: string) => void;
  onFinalize: () => void;
  onCopyFinal: () => void;
  onStopGeneration: () => void;
  onRetryGeneration: () => void;
  online: boolean;
  canGenerateOutline: boolean;
  canGenerateDraft: boolean;
  voices?: readonly TtsVoiceItem[];
  defaultVoicePresetId?: string;
  castOverrides?: Record<string, CastOverrideSetting>;
  onCastOverrideChange?: (
    speaker: string,
    voicePresetId: string,
    voiceMode?: 'default' | 'alternate'
  ) => void;
}

const ARTICLE_STEPS: ReadonlyArray<{ id: ContentStage; label: string }> = [
  { id: 'idea', label: 'Ý tưởng' },
  { id: 'outline', label: 'Dàn ý' },
  { id: 'draft', label: 'Bản thảo' },
  { id: 'final', label: 'Hoàn thiện' },
];

const PODCAST_STEPS: ReadonlyArray<{ id: ContentStage; label: string }> = [
  { id: 'idea', label: 'Ý tưởng' },
  { id: 'outline', label: 'Dàn ý' },
  { id: 'draft', label: 'Kịch bản' },
  { id: 'final', label: 'Hoàn thiện' },
];

function readReadingFontPx(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEYS.fontSize));
    if ((ARTICLE_FONT_SIZES as readonly number[]).includes(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage access failure
  }
  return DEFAULT_ARTICLE_FONT_SIZE;
}

export function DraftReview({
  mode = 'article',
  stage,
  onSelectStage,
  ideaContent,
  outline,
  outlineCandidate,
  onChangeOutline,
  onAcceptOutlineCandidate,
  onDiscardOutlineCandidate,
  text,
  textCandidate,
  onChangeText,
  onAcceptTextCandidate,
  onDiscardTextCandidate,
  canUndo,
  onUndo,
  generation,
  isCurrentDocStreaming,
  onGenerateOutline,
  onGenerateDraft,
  onRewriteSection,
  onFinalize,
  onCopyFinal,
  onStopGeneration,
  onRetryGeneration,
  online,
  canGenerateOutline,
  canGenerateDraft,
  voices,
  defaultVoicePresetId,
  castOverrides,
  onCastOverrideChange,
}: DraftReviewProps) {
  const [fontSizePx] = useState<number>(() => readReadingFontPx());
  const [outlineViewMode, setOutlineViewMode] = useState<'edit' | 'items'>('edit');
  const [newOutlineItem, setNewOutlineItem] = useState('');
  const [draftViewMode, setDraftViewMode] = useState<'edit' | 'preview' | 'spoken'>('edit');
  const [outlineCompareTab, setOutlineCompareTab] = useState<'current' | 'candidate'>('candidate');
  const [draftCompareTab, setDraftCompareTab] = useState<'current' | 'candidate'>('candidate');
  const [actionsOpen, setActionsOpen] = useState(false);
  const [regenerateNote, setRegenerateNote] = useState('');
  const [selectedParagraphIdx, setSelectedParagraphIdx] = useState<number | null>(null);
  const [sectionNote, setSectionNote] = useState('');
  const [autoScrollPinned, setAutoScrollPinned] = useState(true);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorEndRef = useRef<HTMLDivElement | null>(null);

  const isPodcast = mode === 'podcast';
  const steps = isPodcast ? PODCAST_STEPS : ARTICLE_STEPS;
  const stageIdx = steps.findIndex((s) => s.id === stage);

  const isStreamingHere =
    isCurrentDocStreaming &&
    ((stage === 'outline' && generation.task === 'outline') ||
      ((stage === 'draft' || stage === 'final') &&
        (generation.task === 'draft' ||
          generation.task === 'script' ||
          generation.task === 'section')));

  const activeOutlineDisplay = useMemo(() => {
    if (isStreamingHere && stage === 'outline') {
      return generation.streamText;
    }
    if (outlineCandidate && outlineCompareTab === 'candidate') {
      return outlineCandidate;
    }
    return outline;
  }, [isStreamingHere, stage, generation.streamText, outlineCandidate, outlineCompareTab, outline]);

  const activeDraftDisplay = useMemo(() => {
    if (
      isStreamingHere &&
      (stage === 'draft' || stage === 'final') &&
      (generation.task === 'draft' || generation.task === 'script')
    ) {
      return generation.streamText;
    }
    if (textCandidate && draftCompareTab === 'candidate') {
      return textCandidate;
    }
    return text;
  }, [
    isStreamingHere,
    stage,
    generation.task,
    generation.streamText,
    textCandidate,
    draftCompareTab,
    text,
  ]);

  const parsedOutline = useMemo(
    () => parseOutlineSections(outline),
    [outline]
  );
  const draftParagraphs = useMemo(
    () => splitDraftParagraphs(text),
    [text]
  );
  const dialogueAnalysis = useMemo(() => {
    if (!isPodcast) {
      return null;
    }
    return parseDialogueScript(activeDraftDisplay, {
      defaultPresetId: defaultVoicePresetId ?? 'van-son',
      castOverrides: castOverrides ?? {},
    });
  }, [isPodcast, activeDraftDisplay, defaultVoicePresetId, castOverrides]);

  useEffect(() => {
    if (!isPodcast && draftViewMode === 'spoken') {
      setDraftViewMode('edit');
    }
  }, [isPodcast, draftViewMode]);

  const handleInsertVocalTag = (tag: string) => {
    const el = textareaRef.current;
    const currentVal = activeDraftDisplay;
    const start = el ? el.selectionStart : currentVal.length;
    const end = el ? el.selectionEnd : currentVal.length;
    const before = currentVal.slice(0, start);
    const after = currentVal.slice(end);
    const padLeft = before.length > 0 && !/[\s\n]$/.test(before) ? ' ' : '';
    const padRight = after.length > 0 && !/^[\s\n.,!?;:]/.test(after) ? ' ' : '';
    const inserted = `${padLeft}${tag}${padRight}`;
    const nextVal = `${before}${inserted}${after}`;
    onChangeText(nextVal);
    if (el) {
      const caretPos = start + inserted.length;
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(caretPos, caretPos);
      });
    }
  };

  // Auto-grow textarea height smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.max(220, el.scrollHeight)}px`;
  }, [activeOutlineDisplay, activeDraftDisplay, stage, draftViewMode, outlineViewMode, fontSizePx]);

  // Track user scroll position during streaming so we pause auto-scroll if user scrolls up
  useEffect(() => {
    if (!isStreamingHere) {
      setShowScrollBottomBtn(false);
      return;
    }
    const handleScroll = () => {
      const distanceFromBottom =
        document.documentElement.scrollHeight -
        (window.scrollY + window.innerHeight);
      if (distanceFromBottom > 120) {
        setAutoScrollPinned(false);
        setShowScrollBottomBtn(true);
      } else {
        setAutoScrollPinned(true);
        setShowScrollBottomBtn(false);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isStreamingHere]);

  useEffect(() => {
    if (isStreamingHere && autoScrollPinned && editorEndRef.current) {
      editorEndRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isStreamingHere, autoScrollPinned, generation.streamText]);

  const handleJumpToBottom = () => {
    setAutoScrollPinned(true);
    setShowScrollBottomBtn(false);
    editorEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const wordCount = useMemo(() => {
    if (stage === 'outline') {
      return countVietnameseWords(activeOutlineDisplay);
    }
    if (stage === 'draft' || stage === 'final') {
      return countVietnameseWords(activeDraftDisplay);
    }
    return 0;
  }, [stage, activeOutlineDisplay, activeDraftDisplay]);

  const primaryCta = useMemo(() => {
    if (isCurrentDocStreaming) {
      return {
        label: 'Dừng',
        variant: 'danger' as const,
        icon: Square,
        disabled: false,
        action: onStopGeneration,
      };
    }
    if (stage === 'idea') {
      return {
        label: 'Tạo dàn ý',
        variant: 'primary' as const,
        icon: Wand2,
        disabled: !online || !canGenerateOutline,
        action: () => onGenerateOutline(),
      };
    }
    if (stage === 'outline') {
      return {
        label:
          text.trim().length > 0
            ? 'Duyệt và tiếp tục'
            : isPodcast
              ? 'Tạo kịch bản'
              : 'Tạo bản thảo',
        variant: 'primary' as const,
        icon: Wand2,
        disabled:
          text.trim().length > 0
            ? false
            : !online || !canGenerateDraft,
        action: () => {
          if (text.trim().length > 0) {
            onSelectStage('draft');
          } else {
            onGenerateDraft();
          }
        },
      };
    }
    if (stage === 'draft') {
      return {
        label: 'Hoàn thiện và lưu',
        variant: 'primary' as const,
        icon: Check,
        disabled: !text.trim(),
        action: onFinalize,
      };
    }
    return {
      label: isPodcast ? 'Sao chép kịch bản' : 'Sao chép bài viết',
      variant: 'primary' as const,
      icon: ClipboardCopy,
      disabled: !text.trim(),
      action: onCopyFinal,
    };
  }, [
    isCurrentDocStreaming,
    isPodcast,
    stage,
    online,
    canGenerateOutline,
    canGenerateDraft,
    text,
    onStopGeneration,
    onGenerateOutline,
    onGenerateDraft,
    onSelectStage,
    onFinalize,
    onCopyFinal,
  ]);

  const PrimaryIcon = primaryCta.icon;

  const statusText = useMemo(() => {
    if (isCurrentDocStreaming) {
      if (generation.status === 'connecting') {
        return 'Đang kết nối máy chủ AI…';
      }
      if (generation.task === 'outline') {
        return 'Đang lập dàn ý…';
      }
      if (generation.task === 'section') {
        return 'Đang viết lại đoạn đã chọn…';
      }
      if (generation.task === 'script') {
        return 'Đang viết kịch bản podcast…';
      }
      return 'Đang viết bản thảo…';
    }
    if (generation.status === 'error' && generation.errorMessage) {
      return generation.errorMessage;
    }
    if (generation.status === 'cancelled') {
      return 'Đã dừng tạo nội dung theo yêu cầu.';
    }
    if (generation.status === 'done' && generation.model) {
      return 'Đã hoàn tất lượt tạo gần nhất.';
    }
    return '';
  }, [isCurrentDocStreaming, generation]);

  return (
    <div className="space-y-4">
      <nav
        aria-label={isPodcast ? 'Tiến trình podcast' : 'Tiến trình bài viết'}
        className="overflow-x-auto pb-1"
      >
        <ol className="flex items-center gap-1.5 min-w-max">
          {steps.map((step, idx) => {
            const isCurrent = step.id === stage;
            const isPast = idx < stageIdx;
            const canClick =
              !isCurrentDocStreaming &&
              (idx <= stageIdx ||
                (step.id === 'outline' && outline.trim().length > 0) ||
                (step.id === 'draft' && text.trim().length > 0));
            return (
              <li key={step.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canClick}
                  onClick={() => canClick && onSelectStage(step.id)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`min-h-[44px] px-3 py-1.5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    isCurrent
                      ? 'bg-[#622599] text-white'
                      : isPast
                        ? 'bg-white text-[#622599] border border-[#622599]/30 hover:bg-[#F4EEF9] cursor-pointer'
                        : canClick
                          ? 'bg-white text-[#1F1535] border border-[#999999]/35 hover:bg-[#F4EEF9] cursor-pointer'
                          : 'bg-white/60 text-[#5A5A5A] border border-[#999999]/20 cursor-not-allowed'
                  }`}
                >
                  {isPast ? (
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{step.label}</span>
                </button>
                {idx < steps.length - 1 ? (
                  <span className="text-[#5A5A5A] text-sm" aria-hidden="true">
                    ›
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </nav>

      {stage === 'idea' ? (
        ideaContent
      ) : stage === 'outline' ? (
        <Card
          title={isPodcast ? 'Dàn ý tập Podcast' : 'Dàn ý bài viết'}
          subtitle={
            wordCount > 0
              ? `Khoảng ${wordCount.toLocaleString('vi-VN')} chữ. Bạn có thể sửa trực tiếp hoặc sắp xếp từng mục.`
              : isPodcast
                ? 'Chỉnh sửa và duyệt dàn ý trước khi viết kịch bản podcast.'
                : 'Chỉnh sửa và duyệt dàn ý trước khi viết bản thảo.'
          }
        >
          <div className="space-y-3">
            {outlineCandidate && !isStreamingHere ? (
              <div className="p-3 rounded-[12px] bg-[#F4EEF9] border border-[#622599]/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    ariaLabel="So sánh dàn ý"
                    value={outlineCompareTab}
                    onChange={setOutlineCompareTab}
                    options={[
                      { value: 'current', label: 'Hiện tại' },
                      { value: 'candidate', label: 'Bản mới' },
                    ]}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onAcceptOutlineCandidate();
                        setOutlineCompareTab('current');
                      }}
                    >
                      Dùng bản mới
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onDiscardOutlineCandidate}
                    >
                      Giữ bản cũ
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented
                ariaLabel="Chế độ sửa dàn ý"
                value={outlineViewMode}
                onChange={setOutlineViewMode}
                options={[
                  { value: 'edit', label: 'Sửa trực tiếp' },
                  { value: 'items', label: 'Sắp xếp mục' },
                ]}
              />
            </div>

            {outlineViewMode === 'edit' || isStreamingHere ? (
              <div className="relative">
                <textarea
                  ref={textareaRef}
                  aria-label="Nội dung dàn ý"
                  readOnly={isStreamingHere || Boolean(outlineCandidate && outlineCompareTab === 'candidate')}
                  value={activeOutlineDisplay}
                  onChange={(e) => onChangeOutline(e.target.value)}
                  maxLength={15000}
                  placeholder="Dàn ý bài viết sẽ hiện tại đây…"
                  style={{ fontSize: `${fontSizePx}px` }}
                  className="article-body w-full min-h-[220px] px-3.5 py-3 rounded-[12px] border border-[#999999]/50 bg-white text-[#1F1535] focus:outline-2 focus:outline-[#622599] resize-none"
                />
                {isStreamingHere ? (
                  <span
                    className="inline-block w-2 h-4 bg-[#622599] animate-pulse ml-1 align-middle"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5">
                {parsedOutline.preambleLines.length > 0 ? (
                  <div className="p-3 rounded-[10px] bg-[#F4EEF9] text-sm text-[#1F1535] whitespace-pre-wrap">
                    {parsedOutline.preambleLines.join('\n')}
                  </div>
                ) : null}

                {parsedOutline.items.length === 0 ? (
                  <p className="text-sm text-[#5A5A5A]">
                    Chưa có mục đánh số (1., 2., 3.). Hãy chuyển sang "Sửa trực
                    tiếp" hoặc thêm mục mới bên dưới.
                  </p>
                ) : (
                  parsedOutline.items.map((item, idx) => (
                    <div
                      key={`${idx}-${item.slice(0, 16)}`}
                      className="p-3 rounded-[12px] border border-[#999999]/30 bg-white flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-bold text-[#622599]">
                          Mục {idx + 1}
                        </span>
                        <p className="text-sm text-[#1F1535] whitespace-pre-wrap mt-0.5">
                          {item}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() =>
                            onChangeOutline(moveOutlineItem(outline, idx, -1))
                          }
                          aria-label={`Đưa mục ${idx + 1} lên`}
                        >
                          <ArrowUp className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={idx === parsedOutline.items.length - 1}
                          onClick={() =>
                            onChangeOutline(moveOutlineItem(outline, idx, 1))
                          }
                          aria-label={`Đưa mục ${idx + 1} xuống`}
                        >
                          <ArrowDown className="w-4 h-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            onChangeOutline(deleteOutlineItem(outline, idx))
                          }
                          aria-label={`Xóa mục ${idx + 1}`}
                        >
                          <Trash2 className="w-4 h-4 text-[#C42F1C]" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    type="text"
                    value={newOutlineItem}
                    onChange={(e) => setNewOutlineItem(e.target.value)}
                    placeholder="Thêm một mục mới vào dàn ý…"
                    aria-label="Nội dung mục dàn ý mới"
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-[10px] border border-[#999999]/60 bg-white text-[#1F1535] focus:outline-2 focus:outline-[#622599]"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!newOutlineItem.trim()}
                    onClick={() => {
                      onChangeOutline(addOutlineItem(outline, newOutlineItem));
                      setNewOutlineItem('');
                    }}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Thêm mục
                  </Button>
                </div>
              </div>
            )}

            <div ref={editorEndRef} />
          </div>
        </Card>
      ) : (
        <Card
          title={
            stage === 'final'
              ? isPodcast
                ? 'Kịch bản hoàn thiện'
                : 'Bản hoàn thiện'
              : isPodcast
                ? 'Kịch bản Podcast'
                : 'Bản thảo bài viết'
          }
          subtitle={
            wordCount > 0
              ? `Khoảng ${wordCount.toLocaleString('vi-VN')} chữ. Ở chế độ Xem trước, chạm vào một đoạn để viết lại riêng đoạn đó.`
              : isPodcast
                ? 'Nội dung kịch bản nói podcast sẽ hiện tại đây.'
                : 'Nội dung bản thảo sẽ hiện tại đây.'
          }
        >
          <div className="space-y-3">
            {textCandidate && !isStreamingHere ? (
              <div className="p-3 rounded-[12px] bg-[#F4EEF9] border border-[#622599]/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    ariaLabel={isPodcast ? 'So sánh kịch bản' : 'So sánh bản thảo'}
                    value={draftCompareTab}
                    onChange={setDraftCompareTab}
                    options={[
                      { value: 'current', label: 'Hiện tại' },
                      { value: 'candidate', label: 'Bản mới' },
                    ]}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onAcceptTextCandidate();
                        setDraftCompareTab('current');
                      }}
                    >
                      Dùng bản mới
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onDiscardTextCandidate}
                    >
                      Giữ bản cũ
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented
                ariaLabel={isPodcast ? 'Chế độ xem kịch bản' : 'Chế độ xem bản thảo'}
                value={isStreamingHere ? 'edit' : draftViewMode}
                onChange={(next) => {
                  setDraftViewMode(next);
                  setSelectedParagraphIdx(null);
                }}
                options={
                  isPodcast
                    ? [
                        { value: 'edit', label: 'Soạn thảo' },
                        { value: 'spoken', label: 'AI đọc thực tế' },
                        { value: 'preview', label: 'Xem trước' },
                      ]
                    : [
                        { value: 'edit', label: 'Soạn thảo' },
                        { value: 'preview', label: 'Xem trước' },
                      ]
                }
              />
            </div>

            {draftViewMode === 'edit' || isStreamingHere ? (
              <div className="space-y-2.5">
                {isPodcast && !isStreamingHere ? (
                  <ExpressionToolbar
                    disabled={Boolean(textCandidate && draftCompareTab === 'candidate')}
                    onInsertTag={handleInsertVocalTag}
                  />
                ) : null}
                <div className="relative">
                  <textarea
                    ref={textareaRef}
                    aria-label={isPodcast ? 'Nội dung kịch bản podcast' : 'Nội dung bản thảo'}
                    readOnly={isStreamingHere || Boolean(textCandidate && draftCompareTab === 'candidate')}
                    value={activeDraftDisplay}
                    onChange={(e) => onChangeText(e.target.value)}
                    maxLength={60000}
                    placeholder={
                      isPodcast
                        ? 'Kịch bản podcast sẽ hiện tại đây… Có thể viết "Tên nhân vật: Lời thoại" để phân vai tự động.'
                        : 'Bản thảo bài viết sẽ hiện tại đây…'
                    }
                    style={{ fontSize: `${fontSizePx}px` }}
                    className="article-body w-full min-h-[260px] px-3.5 py-3 rounded-[12px] border border-[#999999]/50 bg-white text-[#1F1535] focus:outline-2 focus:outline-[#622599] resize-none"
                  />
                  {isStreamingHere ? (
                    <span
                      className="inline-block w-2 h-4 bg-[#622599] animate-pulse ml-1 align-middle"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              </div>
            ) : draftViewMode === 'spoken' && isPodcast && dialogueAnalysis ? (
              <DialogueScriptPreview
                analysis={dialogueAnalysis}
                voices={voices ?? []}
                castOverrides={castOverrides ?? {}}
              />
            ) : (
              <div className="space-y-3">
                {draftParagraphs.length === 0 ? (
                  <p className="text-sm text-[#5A5A5A]">
                    Chưa có nội dung bản thảo để xem trước.
                  </p>
                ) : (
                  <div
                    style={{ fontSize: `${fontSizePx}px` }}
                    className="article-body space-y-3"
                  >
                    {draftParagraphs.map((paragraph, idx) => {
                      const isSelected = selectedParagraphIdx === idx;
                      return (
                        <div key={`${idx}-${paragraph.slice(0, 12)}`}>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedParagraphIdx(isSelected ? null : idx)
                            }
                            aria-pressed={isSelected}
                            className={`w-full text-left p-2.5 rounded-[10px] transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#F4EEF9] ring-2 ring-[#622599]'
                                : 'hover:bg-[#F4EEF9]/60'
                            }`}
                          >
                            <div className="prose prose-sm max-w-none text-[#1F1535]">
                              <Markdown>{paragraph}</Markdown>
                            </div>
                          </button>

                          {isSelected ? (
                            <div className="mt-2 p-3 rounded-[12px] bg-[#F4EEF9] border border-[#622599]/25 space-y-2">
                              <p className="text-xs font-semibold text-[#622599]">
                                Viết lại đoạn #{idx + 1}
                              </p>
                              <input
                                type="text"
                                maxLength={300}
                                value={sectionNote}
                                onChange={(e) => setSectionNote(e.target.value)}
                                placeholder="Ghi chú muốn chỉnh đoạn này (≤ 300 ký tự, tùy chọn)…"
                                aria-label="Ghi chú viết lại đoạn"
                                className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[#999999]/60 bg-white text-[#1F1535] text-sm focus:outline-2 focus:outline-[#622599]"
                              />
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={!online || isCurrentDocStreaming}
                                  onClick={() => {
                                    onRewriteSection(
                                      paragraph,
                                      idx,
                                      sectionNote
                                    );
                                    setSectionNote('');
                                    setSelectedParagraphIdx(null);
                                  }}
                                >
                                  <Wand2 className="w-4 h-4" aria-hidden="true" />
                                  Viết lại đoạn này
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setSelectedParagraphIdx(null)}
                                >
                                  Hủy chọn
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isPodcast &&
            !isStreamingHere &&
            dialogueAnalysis &&
            voices &&
            voices.length > 0 &&
            onCastOverrideChange ? (
              <CastManager
                analysis={dialogueAnalysis}
                voices={voices}
                castOverrides={castOverrides ?? {}}
                onCastOverrideChange={onCastOverrideChange}
              />
            ) : null}

            <div ref={editorEndRef} />
          </div>
        </Card>
      )}

      {/* Single compact aria-live status line directly beneath the workspace */}
      <div
        aria-live="polite"
        className="min-h-[28px] px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5A5A]"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {statusText ? (
            <span
              className={
                generation.status === 'error'
                  ? 'text-[#C42F1C] font-medium'
                  : 'text-[#1F1535] font-medium'
              }
            >
              {statusText}
            </span>
          ) : null}
          {generation.model ? (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-[#999999]/30">
              {generation.model}
            </span>
          ) : null}
          {generation.keySlot !== null ? (
            <KeySlotChip keySlot={generation.keySlot} />
          ) : null}
        </div>

        {(generation.status === 'error' || generation.status === 'cancelled') &&
        generation.retryable &&
        !isCurrentDocStreaming ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={!online}
            onClick={onRetryGeneration}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Thử lại
          </Button>
        ) : null}
      </div>

      {showScrollBottomBtn ? (
        <div className="flex justify-center">
          <Button variant="secondary" size="sm" onClick={handleJumpToBottom}>
            ↓ Xuống cuối
          </Button>
        </div>
      ) : null}

      {/* Sticky bottom action bar inside scroll region (never exceeds fixed chrome budget) */}
      <div className="sticky bottom-2 z-30 bg-white/95 backdrop-blur border border-[#999999]/25 rounded-[14px] px-3 py-2 shadow-md flex items-center justify-between gap-2">
        <Button
          variant={primaryCta.variant}
          disabled={primaryCta.disabled}
          onClick={primaryCta.action}
          className="flex-1 sm:flex-initial"
        >
          <PrimaryIcon className="w-4 h-4" aria-hidden="true" />
          <span>{primaryCta.label}</span>
        </Button>

        <Button
          variant="ghost"
          size="sm"
          aria-label="Thêm thao tác"
          onClick={() => setActionsOpen(true)}
        >
          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
        </Button>
      </div>

      <BottomSheet
        open={actionsOpen}
        onClose={() => setActionsOpen(false)}
        title="Thao tác bổ sung"
      >
        <div className="space-y-4">
          {stage === 'outline' || stage === 'draft' ? (
            <div className="space-y-2">
              <label className="block">
                <span className="block text-sm font-medium text-[#1F1535] mb-1">
                  Ghi chú để tạo lại (≤ 300 ký tự, tùy chọn)
                </span>
                <input
                  type="text"
                  maxLength={300}
                  value={regenerateNote}
                  onChange={(e) => setRegenerateNote(e.target.value)}
                  placeholder="Ví dụ: Viết ngắn hơn, thêm chi tiết trại hè…"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[#999999]/60 bg-white text-[#1F1535] focus:outline-2 focus:outline-[#622599]"
                />
              </label>
              <Button
                variant="secondary"
                className="w-full"
                disabled={
                  !online ||
                  isCurrentDocStreaming ||
                  (stage === 'outline' ? !canGenerateOutline : !canGenerateDraft)
                }
                onClick={() => {
                  const note = regenerateNote;
                  setRegenerateNote('');
                  setActionsOpen(false);
                  if (stage === 'outline') {
                    onGenerateOutline(note);
                  } else {
                    onGenerateDraft(note);
                  }
                }}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                {stage === 'outline'
                  ? 'Tạo lại dàn ý'
                  : isPodcast
                    ? 'Tạo lại kịch bản'
                    : 'Tạo lại bản thảo'}
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2">
            {isCurrentDocStreaming ? (
              <Button
                variant="danger"
                className="w-full"
                onClick={() => {
                  setActionsOpen(false);
                  onStopGeneration();
                }}
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                Dừng lượt tạo hiện tại
              </Button>
            ) : null}

            <Button
              variant="ghost"
              className="w-full justify-start"
              disabled={!canUndo || isCurrentDocStreaming}
              onClick={() => {
                setActionsOpen(false);
                onUndo();
              }}
            >
              <Undo2 className="w-4 h-4" aria-hidden="true" />
              Hoàn tác thay đổi gần nhất
            </Button>

            {text.trim().length > 0 ? (
              <Button
                variant="ghost"
                className="w-full justify-start"
                onClick={() => {
                  setActionsOpen(false);
                  onCopyFinal();
                }}
              >
                <ClipboardCopy className="w-4 h-4" aria-hidden="true" />
                {isPodcast ? 'Sao chép toàn bộ kịch bản' : 'Sao chép toàn bộ bài viết'}
              </Button>
            ) : null}
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
