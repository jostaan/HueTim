import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Headphones,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  normalizeIdeaTitleKey,
  type IdeaCatalogItem,
  type SuggestedIdeaItem,
} from '../../shared/ideas.ts';
import { normalizeForSearch } from '../../shared/vi.ts';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Chip, KeySlotChip } from '../components/ui/Chip.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { fetchGenresMeta, type GenreMetaItem } from '../services/api.ts';
import {
  prepareNewWriteDraftFromIdea,
  removeUserIdeaFromCatalogCache,
  useIdeasCatalog,
} from '../services/ideasCache.ts';
import {
  addAllRemainingSuggestedIdeas,
  addSingleSuggestedIdea,
  runSuggestIdeas,
  setSuggestTopic,
  undoAddedSuggestedIdea,
  useIdeaSuggestState,
} from '../services/ideaSuggestStore.ts';
import { deleteUserIdea } from '../services/store.ts';

type FilterGroupValue = 'all' | 'mine' | string;

export default function IdeasPage({
  uid,
  onNavigateToWrite,
}: {
  uid: string;
  onNavigateToWrite: () => void;
}) {
  const { showToast } = useToast();
  const online = useOnlineStatus();
  const catalog = useIdeasCatalog(uid);
  const suggest = useIdeaSuggestState(uid);

  const [genres, setGenres] = useState<GenreMetaItem[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<FilterGroupValue>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCatalogIds, setExpandedCatalogIds] = useState<
    Record<string, boolean>
  >({});
  const [expandedSuggestKeys, setExpandedSuggestKeys] = useState<
    Record<string, boolean>
  >({});
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetchGenresMeta()
      .then((items) => {
        if (active) setGenres(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const genreMap = useMemo(() => {
    const map = new Map<string, GenreMetaItem>();
    for (const g of genres) {
      map.set(g.id, g);
    }
    return map;
  }, [genres]);

  const groupMap = useMemo(() => {
    const map = new Map<string, { name: string; colorIndex: 0 | 1 | 2 }>();
    for (const grp of catalog.groups) {
      map.set(grp.id, { name: grp.name, colorIndex: grp.colorIndex });
    }
    return map;
  }, [catalog.groups]);

  const mergedCatalog = useMemo<IdeaCatalogItem[]>(() => {
    return [...catalog.userIdeas, ...catalog.staticIdeas];
  }, [catalog.userIdeas, catalog.staticIdeas]);

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of mergedCatalog) {
      counts.set(item.groupId, (counts.get(item.groupId) ?? 0) + 1);
    }
    return counts;
  }, [mergedCatalog]);

  const filteredCatalog = useMemo(() => {
    const q = normalizeForSearch(searchQuery);
    return mergedCatalog.filter((item) => {
      if (selectedGroup === 'mine' && item.source === 'static') {
        return false;
      }
      if (
        selectedGroup !== 'all' &&
        selectedGroup !== 'mine' &&
        item.groupId !== selectedGroup
      ) {
        return false;
      }
      if (!q) {
        return true;
      }
      const genreNames = item.genreIds
        .map((gid) => genreMap.get(gid)?.name ?? '')
        .join(' ');
      const haystack = normalizeForSearch(
        `${item.title} ${item.description} ${item.mainMessage} ${item.audience} ${item.angle} ${genreNames}`
      );
      return haystack.includes(q);
    });
  }, [mergedCatalog, selectedGroup, searchQuery, genreMap]);

  const unaddedSuggestCount = useMemo(() => {
    return suggest.ideas.filter((item) => {
      const key = normalizeIdeaTitleKey(item.title);
      return !suggest.addedIdsByTitleKey[key];
    }).length;
  }, [suggest.ideas, suggest.addedIdsByTitleKey]);

  const handleSuggestSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!online) {
      showToast('Đang ngoại tuyến, không thể gọi gợi ý AI.', 'warning');
      return;
    }
    void runSuggestIdeas(uid, { isRetry: false });
  };

  const handleSuggestRetry = () => {
    if (!online) {
      showToast('Đang ngoại tuyến, không thể gọi gợi ý AI.', 'warning');
      return;
    }
    void runSuggestIdeas(uid, { isRetry: true });
  };

  const handleAddSingleSuggest = async (item: SuggestedIdeaItem) => {
    const res = await addSingleSuggestedIdea(uid, item);
    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }
    if (res.alreadyAdded) {
      showToast('Ý tưởng này đã có trong kho của bạn.', 'info');
      return;
    }
    const groupName = groupMap.get(item.groupId)?.name ?? 'Ý tưởng';
    showToast(`Đã thêm vào kho · nhóm ${groupName}`, 'success', {
      label: 'Hoàn tác',
      onClick: () => {
        void undoAddedSuggestedIdea(uid, res.id, item.title).catch((err) => {
          showToast(
            err instanceof Error ? err.message : 'Không hoàn tác được.',
            'error'
          );
        });
      },
    });
  };

  const handleAddAllFive = async () => {
    const res = await addAllRemainingSuggestedIdeas(uid);
    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }
    if (res.addedCount === 0) {
      showToast('Tất cả ý tưởng gợi ý đã có trong kho.', 'info');
      return;
    }
    showToast(`Đã thêm ${res.addedCount} ý tưởng vào kho.`, 'success');
  };

  const handleWriteFromIdea = (
    item: {
      title: string;
      description?: string;
      mainMessage?: string;
      angle?: string;
      genreIds?: readonly string[];
    },
    kind: 'article' | 'podcast' = 'article'
  ) => {
    const prep = prepareNewWriteDraftFromIdea(item, kind);
    if (!prep.ok) {
      showToast(prep.reason ?? 'Không thể chuyển sang màn hình Viết.', 'warning');
      return;
    }
    onNavigateToWrite();
  };

  const handleDeleteUserIdea = async (item: IdeaCatalogItem) => {
    if (item.source === 'static' || deletingIds[item.id]) {
      return;
    }
    setDeletingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      await deleteUserIdea(uid, item.id);
      removeUserIdeaFromCatalogCache(item.id);
      showToast('Đã xóa ý tưởng khỏi kho.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không xóa được ý tưởng.',
        'error'
      );
    } finally {
      setDeletingIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">Kho ý tưởng</h1>
        <p className="text-sm text-[var(--color-muted)] mt-0.5">
          Gợi ý đề tài mới bằng AI không trùng lặp và khai thác kho ý tưởng Hướng đạo Việt Nam.
        </p>
      </div>

      {/* Section C: AI Idea Suggestion Block */}
      <Card
        title="Gợi ý ý tưởng"
        subtitle="Nhập chủ đề muốn viết; AI gợi ý 5 đề tài mới, tự lọc trùng với kho hiện có."
      >
        <form onSubmit={handleSuggestSubmit} className="space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="suggest-topic-input"
                className="text-sm font-medium text-[var(--color-ink)]"
              >
                Chủ đề
              </label>
              <span className="text-xs tabular-nums text-[var(--color-muted)]">
                {suggest.topic.length}/120
              </span>
            </div>
            <input
              id="suggest-topic-input"
              type="text"
              maxLength={120}
              value={suggest.topic}
              onChange={(e) => setSuggestTopic(e.target.value)}
              placeholder="Ví dụ: Lễ Tuyên hứa cho đoàn sinh mới, trại hè Thiếu, an toàn mạng…"
              className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            loading={suggest.loading}
            disabled={!suggest.topic.trim() || suggest.loading || !online}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Gợi ý 5 ý tưởng
          </Button>
        </form>

        {suggest.loading ? (
          <div className="mt-4 space-y-3" aria-label="Đang tạo gợi ý ý tưởng">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-subtle)] space-y-2"
              >
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ))}
          </div>
        ) : null}

        {!suggest.loading && suggest.errorMessage ? (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-[12px] border border-[#B42A1B]/35 bg-[#B42A1B]/10 text-[var(--color-ink)] space-y-2.5"
          >
            <div className="flex items-start gap-2.5 text-sm">
              <AlertCircle
                className="w-4 h-4 text-[#B42A1B] dark:text-[#FF8A7A] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="break-words">{suggest.errorMessage}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSuggestRetry}
              disabled={!online}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        ) : null}

        {!suggest.loading &&
        !suggest.errorMessage &&
        suggest.lastSuggestedTopic &&
        suggest.ideas.length === 0 ? (
          <div className="mt-4 p-3.5 rounded-[12px] border border-[#8A5200]/35 bg-[#FDF3DF] dark:bg-[#3A2B14] text-sm text-[var(--color-ink)] flex flex-wrap items-center justify-between gap-3">
            <span>Chỉ có 0 ý tưởng mới, bấm Gợi ý lại.</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSuggestRetry}
              disabled={!online}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Gợi ý lại
            </Button>
          </div>
        ) : null}

        {!suggest.loading && suggest.ideas.length > 0 ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
              <span>
                Kết quả cho chủ đề:{' '}
                <strong className="text-[var(--color-ink)]">
                  {suggest.lastSuggestedTopic}
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                {suggest.model ? (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[#245C36] dark:text-[#7CD196] font-medium">
                    {suggest.model}
                  </span>
                ) : null}
                {suggest.keySlot !== null ? (
                  <KeySlotChip keySlot={suggest.keySlot} />
                ) : null}
              </div>
            </div>

            {suggest.ideas.length < 5 ? (
              <div className="p-3 rounded-[10px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/30 text-xs font-medium text-[var(--color-ink)]">
                Chỉ có {suggest.ideas.length} ý tưởng mới, bấm Gợi ý lại
              </div>
            ) : null}

            <div className="space-y-3">
              {suggest.ideas.map((item) => {
                const titleKey = normalizeIdeaTitleKey(item.title);
                const isExpanded = Boolean(expandedSuggestKeys[titleKey]);
                const isAdded = Boolean(suggest.addedIdsByTitleKey[titleKey]);
                const isSaving = Boolean(suggest.savingTitleKeys[titleKey]);
                const grp = groupMap.get(item.groupId);

                return (
                  <article
                    key={titleKey || item.title}
                    className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] p-3.5 space-y-2.5 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSuggestKeys((prev) => ({
                          ...prev,
                          [titleKey]: !prev[titleKey],
                        }))
                      }
                      aria-expanded={isExpanded}
                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <h3 className="text-base font-bold text-[var(--color-ink)] leading-snug">
                          {item.title}
                        </h3>
                        {grp ? (
                          <Chip label={grp.name} colorIndex={grp.colorIndex} />
                        ) : null}
                      </div>
                      <span className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#245C36] dark:text-[#7CD196] shrink-0">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    <p className="text-sm text-[var(--color-ink)] leading-relaxed">
                      {item.description}
                    </p>

                    <div className="text-xs text-[var(--color-muted)] space-y-1">
                      <p>
                        <strong className="text-[var(--color-ink)]">Thông điệp:</strong>{' '}
                        {item.mainMessage}
                      </p>
                      <p>
                        <strong className="text-[var(--color-ink)]">Độc giả:</strong>{' '}
                        {item.audience}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {item.genreIds.map((gid) => {
                        const g = genreMap.get(gid);
                        return (
                          <Chip
                            key={gid}
                            label={g?.name ?? gid}
                            colorIndex={g?.colorIndex ?? 0}
                          />
                        );
                      })}
                    </div>

                    {isExpanded ? (
                      <div className="p-3 rounded-[10px] bg-[var(--bg-subtle)] text-xs text-[var(--color-ink)]">
                        <strong>Hướng triển khai:</strong> {item.angle}
                      </div>
                    ) : null}

                    <div className="pt-1 flex flex-wrap gap-2">
                      <Button
                        variant={isAdded ? 'secondary' : 'primary'}
                        size="sm"
                        disabled={isAdded || isSaving}
                        loading={isSaving}
                        onClick={() => void handleAddSingleSuggest(item)}
                      >
                        {isAdded ? (
                          <>
                            <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                            ✓ Đã thêm
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                            Thêm vào kho
                          </>
                        )}
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleWriteFromIdea(item, 'article')}
                      >
                        <PenLine className="w-4 h-4" aria-hidden="true" />
                        Viết bài từ ý tưởng này
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleWriteFromIdea(item, 'podcast')}
                      >
                        <Headphones className="w-4 h-4" aria-hidden="true" />
                        Làm podcast từ ý tưởng này
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Sticky bottom bar of result block */}
            <div className="sticky bottom-16 md:bottom-3 z-20 bg-[var(--bg-card)]/95 backdrop-blur border border-[#245C36]/25 rounded-[14px] p-2.5 shadow-md flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={handleSuggestRetry}
                disabled={suggest.loading || !online}
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Gợi ý lại
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="flex-1"
                loading={suggest.batchSaving}
                disabled={suggest.batchSaving || unaddedSuggestCount === 0}
                onClick={() => void handleAddAllFive()}
              >
                <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                {unaddedSuggestCount === 0
                  ? '✓ Đã thêm tất cả'
                  : unaddedSuggestCount === 5
                    ? 'Thêm cả 5'
                    : `Thêm cả 5 (còn ${unaddedSuggestCount})`}
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {/* Section B: Horizontally scrollable group chips + Accent-insensitive Search + Merged Catalog */}
      <Card
        title="Kho đề tài Hướng đạo"
        subtitle={`${mergedCatalog.length} ý tưởng (${catalog.staticIdeas.length} mẫu chuẩn + ${catalog.userIdeas.length} của tôi).`}
      >
        <div className="space-y-3">
          <div
            role="tablist"
            aria-label="Lọc theo nhóm đề tài"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            <Chip
              label={`Tất cả (${mergedCatalog.length})`}
              colorIndex={0}
              selected={selectedGroup === 'all'}
              onClick={() => setSelectedGroup('all')}
            />
            <Chip
              label={`Của tôi (${catalog.userIdeas.length})`}
              colorIndex={2}
              selected={selectedGroup === 'mine'}
              onClick={() => setSelectedGroup('mine')}
            />
            {catalog.groups.map((grp) => (
              <Chip
                key={grp.id}
                label={`${grp.name} (${groupCounts.get(grp.id) ?? 0})`}
                colorIndex={grp.colorIndex}
                selected={selectedGroup === grp.id}
                onClick={() => setSelectedGroup(grp.id)}
              />
            ))}
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh theo tên, nội dung, thể loại (hỗ trợ không dấu)…"
              aria-label="Tìm kiếm ý tưởng"
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
            />
          </div>

          {catalog.loading && !catalog.loaded ? (
            <div className="space-y-2.5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : catalog.error ? (
            <div className="p-3 rounded-[10px] bg-[#B42A1B]/10 text-sm text-[#B42A1B] dark:text-[#FF8A7A]">
              {catalog.error}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-[var(--bg-subtle)] text-sm text-[var(--color-muted)] text-center space-y-1">
              {selectedGroup === 'mine' && catalog.userIdeas.length === 0 ? (
                <p>
                  Bạn chưa lưu ý tưởng riêng nào. Hãy dùng khung{' '}
                  <strong>Gợi ý ý tưởng</strong> phía trên rồi bấm{' '}
                  <strong>Thêm vào kho</strong>.
                </p>
              ) : (
                <p>Không có ý tưởng nào khớp với bộ lọc hiện tại.</p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredCatalog.map((item) => {
                const isExpanded = Boolean(expandedCatalogIds[item.id]);
                const isMine = item.source !== 'static';
                const grp = groupMap.get(item.groupId);

                return (
                  <article
                    key={item.id}
                    className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] p-3.5 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCatalogIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      aria-expanded={isExpanded}
                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <h3 className="text-sm md:text-base font-bold text-[var(--color-ink)] leading-snug">
                          {item.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isMine ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#245C36] dark:bg-[#3A8C55] text-white">
                              Của tôi
                            </span>
                          ) : null}
                          {grp ? (
                            <Chip
                              label={grp.name}
                              colorIndex={grp.colorIndex}
                            />
                          ) : null}
                        </div>
                      </div>
                      <span className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#245C36] dark:text-[#7CD196] shrink-0">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {isExpanded ? (
                      <div className="mt-3 pt-3 border-t border-[var(--color-hairline)] space-y-2.5">
                        {item.description ? (
                          <p className="text-sm text-[var(--color-ink)] leading-relaxed">
                            {item.description}
                          </p>
                        ) : null}

                        <div className="text-xs text-[var(--color-muted)] space-y-1">
                          {item.mainMessage ? (
                            <p>
                              <strong className="text-[var(--color-ink)]">
                                Thông điệp:
                              </strong>{' '}
                              {item.mainMessage}
                            </p>
                          ) : null}
                          {item.audience ? (
                            <p>
                              <strong className="text-[var(--color-ink)]">
                                Độc giả:
                              </strong>{' '}
                              {item.audience}
                            </p>
                          ) : null}
                        </div>

                        {item.genreIds.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {item.genreIds.map((gid) => {
                              const g = genreMap.get(gid);
                              return (
                                <Chip
                                  key={gid}
                                  label={g?.name ?? gid}
                                  colorIndex={g?.colorIndex ?? 0}
                                />
                              );
                            })}
                          </div>
                        ) : null}

                        {item.angle ? (
                          <div className="p-3 rounded-[10px] bg-[var(--bg-subtle)] text-xs text-[var(--color-ink)]">
                            <strong>Hướng triển khai:</strong> {item.angle}
                          </div>
                        ) : null}

                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleWriteFromIdea(item, 'article')}
                            >
                              <PenLine className="w-4 h-4" aria-hidden="true" />
                              Viết bài từ ý tưởng này
                            </Button>

                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleWriteFromIdea(item, 'podcast')}
                            >
                              <Headphones className="w-4 h-4" aria-hidden="true" />
                              Làm podcast từ ý tưởng này
                            </Button>
                          </div>

                          {isMine ? (
                            <Button
                              variant="danger"
                              size="sm"
                              loading={Boolean(deletingIds[item.id])}
                              onClick={() => void handleDeleteUserIdea(item)}
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                              Xóa
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
