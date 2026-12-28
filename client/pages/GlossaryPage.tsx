import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  DownloadCloud,
  Pencil,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  MAX_PRONUNCIATION_ENTRIES,
  MAX_PRONUNCIATION_SPOKEN_CHARS,
  MAX_PRONUNCIATION_TERM_CHARS,
  normalizePronunciationEntries,
  type PronunciationEntry,
} from '../../shared/pronunciation.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import { BASE_SPEED, LIST_PAGE_SIZE } from '../config/app.ts';
import {
  fetchGlossarySeed,
  fetchTtsVoiceSample,
  fetchTtsVoices,
} from '../services/api.ts';
import {
  getCachedSampleAudio,
  putCachedSampleAudio,
} from '../services/audioIdbCache.ts';
import { playSampleAudioBytes, stopSampleAudio } from '../services/jingle.ts';
import {
  batchImportGlossaryTerms,
  createGlossaryTerm,
  deleteGlossaryTerm,
  getPronunciationDict,
  getVoiceMappings,
  savePronunciationDict,
  subscribeGlossary,
  updateGlossaryTerm,
  type GlossaryItem,
} from '../services/store.ts';
import { recordTtsCallUsage } from '../services/ttsUsageStore.ts';
import { normalizeForSearch } from '../utils/vi.ts';
import { BottomSheet } from '../components/ui/BottomSheet.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';

interface GlossaryFormState {
  term: string;
  definition: string;
  usage: string;
  source: string;
  verified: boolean;
}

const EMPTY_FORM: GlossaryFormState = {
  term: '',
  definition: '',
  usage: '',
  source: '',
  verified: true,
};

interface PronunciationFormState {
  term: string;
  spoken: string;
}

const EMPTY_PRON_FORM: PronunciationFormState = {
  term: '',
  spoken: '',
};

type GlossaryTab = 'glossary' | 'pronunciation';

async function computeShortSampleHash(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(input)
    );
    return Array.from(new Uint8Array(buf))
      .slice(0, 10)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return encodeURIComponent(input).slice(0, 40);
}

export default function GlossaryPage({
  uid,
  embedded = false,
}: {
  uid: string;
  embedded?: boolean;
}) {
  const { showToast } = useToast();
  const online = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<GlossaryTab>('glossary');

  // --- Glossary state ---
  const [items, setItems] = useState<GlossaryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [limitCount, setLimitCount] = useState(LIST_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [searchText, setSearchText] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<GlossaryFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<GlossaryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // --- Pronunciation dictionary state (P7-D) ---
  const [pronEntries, setPronEntries] = useState<PronunciationEntry[]>([]);
  const [pronLoading, setPronLoading] = useState(true);
  const [pronSearchText, setPronSearchText] = useState('');
  const [pronEditorOpen, setPronEditorOpen] = useState(false);
  const [editingPronIndex, setEditingPronIndex] = useState<number | null>(null);
  const [pronForm, setPronForm] = useState<PronunciationFormState>(EMPTY_PRON_FORM);
  const [pronSaving, setPronSaving] = useState(false);
  const [pronDeleteIndex, setPronDeleteIndex] = useState<number | null>(null);
  const [pronTestingKey, setPronTestingKey] = useState<string | null>(null);
  const [pronPlayingKey, setPronPlayingKey] = useState<string | null>(null);

  const [defaultVoiceId, setDefaultVoiceId] = useState('van-son');
  const [defaultPrebuiltVoice, setDefaultPrebuiltVoice] = useState('Puck');
  const [voiceOverrides, setVoiceOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeGlossary(
      uid,
      limitCount,
      (nextItems, more) => {
        setItems(nextItems);
        setHasMore(more);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        showToast(err.message, 'error');
      }
    );
    return unsub;
  }, [uid, limitCount, showToast]);

  useEffect(() => {
    let active = true;
    setPronLoading(true);

    Promise.all([
      getPronunciationDict(uid),
      fetchTtsVoices().catch(() => null),
      getVoiceMappings(uid).catch((): Record<string, string> => ({})),
    ])
      .then(([dict, voicesRes, overrides]) => {
        if (!active) return;
        setPronEntries(dict);
        setVoiceOverrides(overrides);
        if (voicesRes) {
          const defVoice =
            voicesRes.voices.find((v) => v.id === voicesRes.defaultVoicePresetId) ??
            voicesRes.voices[0];
          if (defVoice) {
            setDefaultVoiceId(defVoice.id);
            setDefaultPrebuiltVoice(
              overrides[defVoice.id] || defVoice.prebuiltVoice
            );
          }
        }
      })
      .catch((err) => {
        if (active) {
          showToast(
            err instanceof Error
              ? err.message
              : 'Không tải được từ điển cách đọc.',
            'error'
          );
        }
      })
      .finally(() => {
        if (active) setPronLoading(false);
      });

    return () => {
      active = false;
      stopSampleAudio();
    };
  }, [uid, showToast]);

  const filteredItems = useMemo(() => {
    const q = normalizeForSearch(searchText);
    if (!q) {
      return items;
    }
    return items.filter((item) => {
      const haystack = normalizeForSearch(
        `${item.term} ${item.definition} ${item.usage} ${item.source}`
      );
      return haystack.includes(q);
    });
  }, [items, searchText]);

  const indexedPronEntries = useMemo(() => {
    const q = normalizeForSearch(pronSearchText);
    return pronEntries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => {
        if (!q) return true;
        return normalizeForSearch(`${entry.term} ${entry.spoken}`).includes(q);
      });
  }, [pronEntries, pronSearchText]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setEditorOpen(true);
  };

  const openEditModal = (item: GlossaryItem) => {
    setEditingId(item.id);
    setForm({
      term: item.term,
      definition: item.definition,
      usage: item.usage,
      source: item.source,
      verified: item.verified,
    });
    setEditorOpen(true);
  };

  const handleSaveTerm = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.term.trim() || !form.definition.trim()) {
      showToast('Vui lòng nhập tên thuật ngữ và định nghĩa.', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateGlossaryTerm(uid, editingId, form);
        showToast('Đã cập nhật thuật ngữ.', 'success');
      } else {
        await createGlossaryTerm(uid, form);
        showToast('Đã thêm thuật ngữ mới.', 'success');
      }
      setEditorOpen(false);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không lưu được thuật ngữ.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    setDeleting(true);
    try {
      await deleteGlossaryTerm(uid, deleteTarget.id);
      showToast(`Đã xóa thuật ngữ "${deleteTarget.term}".`, 'info');
      setDeleteTarget(null);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không xóa được thuật ngữ.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleImportSeed = async () => {
    if (!online) {
      return;
    }
    setImporting(true);
    try {
      const seedItems = await fetchGlossarySeed();
      const result = await batchImportGlossaryTerms(uid, seedItems, items);
      if (result.added === 0) {
        showToast('Tất cả thuật ngữ mẫu đã có trong danh sách.', 'info');
      } else {
        showToast(
          `Đã nạp ${result.added} thuật ngữ mẫu vào kho từ điển.`,
          'success'
        );
      }
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : 'Không nạp được thuật ngữ mẫu.',
        'error'
      );
    } finally {
      setImporting(false);
    }
  };

  // --- Pronunciation handlers ---
  const openCreatePronModal = () => {
    if (pronEntries.length >= MAX_PRONUNCIATION_ENTRIES) {
      showToast(
        `Đã đạt tối đa ${MAX_PRONUNCIATION_ENTRIES} mục cách đọc.`,
        'warning'
      );
      return;
    }
    setEditingPronIndex(null);
    setPronForm(EMPTY_PRON_FORM);
    setPronEditorOpen(true);
  };

  const openEditPronModal = (idx: number, entry: PronunciationEntry) => {
    setEditingPronIndex(idx);
    setPronForm({ term: entry.term, spoken: entry.spoken });
    setPronEditorOpen(true);
  };

  const handleSavePronEntry = async (event: FormEvent) => {
    event.preventDefault();
    const term = normalizeNfc(pronForm.term).trim();
    const spoken = normalizeNfc(pronForm.spoken).trim();

    if (!term || !spoken) {
      showToast('Vui lòng nhập đầy đủ cụm viết và cách đọc.', 'warning');
      return;
    }

    const dupIndex = pronEntries.findIndex(
      (entry, i) => entry.term === term && i !== editingPronIndex
    );
    if (dupIndex !== -1) {
      showToast(`Cụm "${term}" đã có trong danh sách (phân biệt chữ HOA/thường).`, 'warning');
      return;
    }

    const rawNext = [...pronEntries];
    if (editingPronIndex !== null) {
      rawNext[editingPronIndex] = { term, spoken };
    } else {
      rawNext.push({ term, spoken });
    }

    const normalizedNext = normalizePronunciationEntries(rawNext);
    setPronSaving(true);
    try {
      const saved = await savePronunciationDict(uid, normalizedNext);
      setPronEntries(saved);
      setPronEditorOpen(false);
      showToast(
        editingPronIndex !== null
          ? 'Đã cập nhật cách đọc.'
          : 'Đã thêm cách đọc mới.',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không lưu được cách đọc.',
        'error'
      );
    } finally {
      setPronSaving(false);
    }
  };

  const handleConfirmDeletePron = async () => {
    if (pronDeleteIndex === null) {
      return;
    }
    const removed = pronEntries[pronDeleteIndex];
    const nextList = pronEntries.filter((_, i) => i !== pronDeleteIndex);
    setPronSaving(true);
    try {
      const saved = await savePronunciationDict(uid, nextList);
      setPronEntries(saved);
      setPronDeleteIndex(null);
      showToast(
        removed ? `Đã xóa cách đọc "${removed.term}".` : 'Đã xóa mục cách đọc.',
        'info'
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không xóa được cách đọc.',
        'error'
      );
    } finally {
      setPronSaving(false);
    }
  };

  const handlePlayPronSample = async (entry: PronunciationEntry) => {
    if (pronTestingKey !== null) {
      return;
    }
    const rowKey = entry.term;
    if (pronPlayingKey === rowKey) {
      stopSampleAudio();
      setPronPlayingKey(null);
      return;
    }

    stopSampleAudio();
    setPronPlayingKey(null);

    try {
      const hash = await computeShortSampleHash(
        `${defaultVoiceId}|${defaultPrebuiltVoice}|${entry.spoken}`
      );
      const cacheKey = `pron_${hash}`;
      const cached = await getCachedSampleAudio(cacheKey);
      if (cached && cached.mp3Bytes.byteLength > 0) {
        setPronPlayingKey(rowKey);
        await playSampleAudioBytes(cached.mp3Bytes, BASE_SPEED, () => {
          setPronPlayingKey((curr) => (curr === rowKey ? null : curr));
        });
        return;
      }

      if (!online) {
        showToast('Đang ngoại tuyến, chưa nghe thử được mục mới.', 'warning');
        return;
      }

      setPronTestingKey(rowKey);
      const res = await fetchTtsVoiceSample({
        voicePresetId: defaultVoiceId,
        voiceOverrides,
        spokenText: entry.spoken,
      });

      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }

      if (!res.cacheHit) {
        void recordTtsCallUsage(res.keySlot);
      }
      if (res.usedSystemFallback) {
        showToast(
          'Key cá nhân không khả dụng với TTS, đang dùng key hệ thống.',
          'info'
        );
      }

      await putCachedSampleAudio(
        cacheKey,
        res.mp3Bytes,
        res.durationMs,
        defaultVoiceId,
        res.model
      ).catch(() => false);

      setPronPlayingKey(rowKey);
      await playSampleAudioBytes(res.mp3Bytes, BASE_SPEED, () => {
        setPronPlayingKey((curr) => (curr === rowKey ? null : curr));
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không phát được mẫu nghe thử.',
        'error'
      );
      setPronPlayingKey(null);
    } finally {
      setPronTestingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={`flex flex-wrap items-start gap-3 ${
          embedded ? 'justify-end' : 'justify-between'
        }`}
      >
        {!embedded ? (
          <div>
            <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">
              Từ điển &amp; Thuật ngữ
            </h1>
            <p className="text-sm text-[var(--color-muted)] mt-1">
              Tra cứu thuật ngữ chuẩn Hướng đạo Việt Nam và thiết lập cách đọc riêng cho Podcast.
            </p>
          </div>
        ) : null}

        <Segmented
          ariaLabel="Chọn mục từ điển"
          value={activeTab}
          onChange={(next) => {
            stopSampleAudio();
            setPronPlayingKey(null);
            setActiveTab(next);
          }}
          options={[
            { value: 'glossary', label: 'Thuật ngữ' },
            {
              value: 'pronunciation',
              label: `Cách đọc (${pronEntries.length})`,
            },
          ]}
        />
      </div>

      {activeTab === 'glossary' ? (
        <Card
          title="Kho thuật ngữ Hướng đạo"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={importing}
                disabled={!online}
                onClick={handleImportSeed}
              >
                <DownloadCloud className="w-4 h-4" aria-hidden="true" />
                Nạp thuật ngữ mẫu
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!online}
                onClick={openCreateModal}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Thêm thuật ngữ
              </Button>
            </div>
          }
        >
          <div className="relative mb-4">
            <Search
              className="w-5 h-5 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm thuật ngữ (có dấu hoặc không dấu, ví dụ: doi truong, hang doi)…"
              aria-label="Tìm thuật ngữ Hướng đạo"
              className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </div>

          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-6 h-6" aria-hidden="true" />}
              title={
                items.length === 0
                  ? 'Chưa có thuật ngữ nào'
                  : 'Không tìm thấy thuật ngữ phù hợp'
              }
              description={
                items.length === 0
                  ? 'Bấm "Nạp thuật ngữ mẫu" để nhập bộ từ điển Hướng đạo Việt Nam chuẩn hoặc tự thêm mục mới.'
                  : 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm.'
              }
              action={
                items.length === 0 ? (
                  <Button
                    variant="primary"
                    loading={importing}
                    disabled={!online}
                    onClick={handleImportSeed}
                  >
                    <DownloadCloud className="w-4 h-4" aria-hidden="true" />
                    Nạp thuật ngữ mẫu
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {filteredItems.map((item) => (
                <article
                  key={item.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--color-ink)]">
                        {item.term}
                      </h2>
                      {item.verified ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#245C36] dark:text-[#7CD196]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Đã đối chiếu</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-[var(--color-ink)] mt-1 leading-relaxed">
                      {item.definition}
                    </p>
                    {item.usage || item.source ? (
                      <p className="text-xs text-[var(--color-muted)] mt-1.5">
                        {[item.usage, item.source].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!online}
                      onClick={() => openEditModal(item)}
                      aria-label={`Sửa ${item.term}`}
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                      Sửa
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={!online}
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Xóa ${item.term}`}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {hasMore ? (
            <div className="mt-4 pt-3 border-t border-[var(--color-hairline)] flex justify-center">
              <Button
                variant="ghost"
                onClick={() => setLimitCount((prev) => prev + LIST_PAGE_SIZE)}
              >
                Tải thêm thuật ngữ
              </Button>
            </div>
          ) : null}
        </Card>
      ) : (
        <Card
          title="Từ điển cách đọc Podcast"
          subtitle={`Mặc định trống (${pronEntries.length}/${MAX_PRONUNCIATION_ENTRIES} mục). Chỉ áp dụng khi đọc Podcast (phân biệt chữ HOA/thường, ưu tiên cụm dài hơn), không làm thay đổi văn bản bài viết đã lưu.`}
          action={
            <Button
              variant="primary"
              size="sm"
              disabled={!online || pronEntries.length >= MAX_PRONUNCIATION_ENTRIES}
              onClick={openCreatePronModal}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Thêm cách đọc
            </Button>
          }
        >
          <div className="relative mb-4">
            <Search
              className="w-5 h-5 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={pronSearchText}
              onChange={(e) => setPronSearchText(e.target.value)}
              placeholder="Tìm từ viết tắt hoặc cách đọc…"
              aria-label="Tìm mục cách đọc Podcast"
              className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </div>

          {pronLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : indexedPronEntries.length === 0 ? (
            <EmptyState
              icon={<Volume2 className="w-6 h-6" aria-hidden="true" />}
              title={
                pronEntries.length === 0
                  ? 'Từ điển cách đọc đang trống'
                  : 'Không tìm thấy mục phù hợp'
              }
              description={
                pronEntries.length === 0
                  ? 'Khi gặp từ viết tắt hoặc tên riêng (ví dụ "HĐVN" -> "Hướng đạo Việt Nam", "Jamboree" -> "Giam-bo-ri"), bạn có thể thêm vào đây để giọng đọc Podcast phát âm chuẩn xác.'
                  : 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm.'
              }
              action={
                pronEntries.length === 0 ? (
                  <Button
                    variant="primary"
                    disabled={!online}
                    onClick={openCreatePronModal}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Thêm cách đọc đầu tiên
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {indexedPronEntries.map(({ entry, idx }) => {
                const isTesting = pronTestingKey === entry.term;
                const isPlaying = pronPlayingKey === entry.term;
                return (
                  <article
                    key={`${idx}-${entry.term}`}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono font-semibold px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196]">
                          {entry.term}
                        </span>
                        <span className="text-[var(--color-muted)]" aria-hidden="true">
                          →
                        </span>
                        <span className="font-medium text-[var(--color-ink)]">
                          {entry.spoken}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        variant={isPlaying ? 'danger' : 'secondary'}
                        size="sm"
                        loading={isTesting}
                        disabled={pronTestingKey !== null && !isTesting}
                        onClick={() => void handlePlayPronSample(entry)}
                        aria-label={`Nghe thử ${entry.term}`}
                      >
                        {isPlaying ? (
                          <>
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            Dừng
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            Nghe thử
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!online || pronSaving}
                        onClick={() => openEditPronModal(idx, entry)}
                        aria-label={`Sửa ${entry.term}`}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                        Sửa
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={!online || pronSaving}
                        onClick={() => setPronDeleteIndex(idx)}
                        aria-label={`Xóa ${entry.term}`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Glossary BottomSheets */}
      <BottomSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Chỉnh sửa thuật ngữ' : 'Thêm thuật ngữ mới'}
      >
        <form id="glossary-form" onSubmit={handleSaveTerm} className="space-y-3">
          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Thuật ngữ *
            </span>
            <input
              type="text"
              required
              maxLength={200}
              value={form.term}
              onChange={(e) => setForm((f) => ({ ...f, term: e.target.value }))}
              placeholder="Ví dụ: Hàng đội (Patrol System)"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Định nghĩa / Giải thích *
            </span>
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={form.definition}
              onChange={(e) =>
                setForm((f) => ({ ...f, definition: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Phạm vi / Cách dùng
            </span>
            <input
              type="text"
              maxLength={1000}
              value={form.usage}
              onChange={(e) => setForm((f) => ({ ...f, usage: e.target.value }))}
              placeholder="Ví dụ: Phương pháp và chương trình"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Nguồn đối chiếu
            </span>
            <input
              type="text"
              maxLength={200}
              value={form.source}
              onChange={(e) =>
                setForm((f) => ({ ...f, source: e.target.value }))
              }
              placeholder="Ví dụ: Tài liệu HĐVN"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={form.verified}
              onChange={(e) =>
                setForm((f) => ({ ...f, verified: e.target.checked }))
              }
              className="w-5 h-5 accent-[#245C36]"
            />
            <span className="text-sm text-[var(--color-ink)]">
              Đã xác nhận chuẩn theo tài liệu HĐVN
            </span>
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Lưu thuật ngữ
            </Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Xác nhận xóa thuật ngữ"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={handleConfirmDelete}
            >
              Xóa vĩnh viễn
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-ink)]">
          Bạn có chắc muốn xóa thuật ngữ{' '}
          <strong>{deleteTarget?.term}</strong> khỏi từ điển cá nhân?
        </p>
      </BottomSheet>

      {/* Pronunciation BottomSheets */}
      <BottomSheet
        open={pronEditorOpen}
        onClose={() => setPronEditorOpen(false)}
        title={
          editingPronIndex !== null
            ? 'Sửa mục cách đọc'
            : 'Thêm cách đọc Podcast'
        }
      >
        <form onSubmit={handleSavePronEntry} className="space-y-3">
          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Từ hoặc cụm từ trong bài (phân biệt chữ HOA/thường) *
            </span>
            <input
              type="text"
              required
              maxLength={MAX_PRONUNCIATION_TERM_CHARS}
              value={pronForm.term}
              onChange={(e) =>
                setPronForm((f) => ({ ...f, term: e.target.value }))
              }
              placeholder="Ví dụ: HĐVN"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
              Đọc thành (văn bản gửi TTS) *
            </span>
            <input
              type="text"
              required
              maxLength={MAX_PRONUNCIATION_SPOKEN_CHARS}
              value={pronForm.spoken}
              onChange={(e) =>
                setPronForm((f) => ({ ...f, spoken: e.target.value }))
              }
              placeholder="Ví dụ: Hướng đạo Việt Nam"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </label>

          <p className="text-xs text-[var(--color-muted)]">
            Chỉ áp dụng đúng nguyên từ (không thay nửa từ) và chỉ dùng khi tạo âm thanh Podcast. Văn bản gốc lưu giữ nguyên.
          </p>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => setPronEditorOpen(false)}
              disabled={pronSaving}
            >
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={pronSaving}>
              Lưu cách đọc
            </Button>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={pronDeleteIndex !== null}
        onClose={() => setPronDeleteIndex(null)}
        title="Xóa mục cách đọc"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setPronDeleteIndex(null)}
              disabled={pronSaving}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={pronSaving}
              onClick={() => void handleConfirmDeletePron()}
            >
              Xóa mục này
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-ink)]">
          Bạn có chắc muốn xóa quy tắc đọc{' '}
          <strong>
            {pronDeleteIndex !== null
              ? pronEntries[pronDeleteIndex]?.term
              : ''}
          </strong>
          ?
        </p>
      </BottomSheet>
    </div>
  );
}
