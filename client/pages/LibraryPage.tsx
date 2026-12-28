import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  Cloud,
  Headphones,
  Lightbulb,
  ListMusic,
  ListTree,
  PenLine,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { formatDateVi } from '../../shared/vi.ts';
import { ContentDetailSheet } from '../components/ContentDetailSheet.tsx';
import { ContentPoster } from '../components/ContentPoster.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Chip } from '../components/ui/Chip.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import { DEFAULT_WORKFLOW_STATE, type WorkflowState } from '../../shared/content.ts';
import { LIST_PAGE_SIZE } from '../config/app.ts';
import { WORKFLOW_STATE_META } from '../services/workflowClient.ts';
import {
  fetchGenresMeta,
  fetchStylesMeta,
  type GenreMetaItem,
  type StyleMetaItem,
} from '../services/api.ts';
import { listCachedAudioSizes } from '../services/audioIdbCache.ts';
import {
  playSingleLibraryDoc,
  startPlaylistPlayback,
  toggleGlobalPlayPause,
  useGlobalPlayerState,
} from '../services/globalPlayer.ts';
import { openSavedContentInWriteTab } from '../services/ideasCache.ts';
import {
  getUserProfile,
  listAllContents,
  listContentsPage,
  type ContentDoc,
  type ContentPodcastMeta,
  type ContentsPageResult,
  type UserProfile,
} from '../services/store.ts';
import {
  buildPlaylistCandidates,
  filterAndSortLibraryItems,
  isContentAudioStale,
  type LibraryKindFilter,
  type LibrarySortOrder,
} from '../utils/libraryFilter.ts';
import { markdownToPlainText } from '../utils/shareFormat.ts';

const GlossaryPage = lazy(() => import('./GlossaryPage.tsx'));

type LibrarySection = 'contents' | 'glossary';

const WORKFLOW_BADGE_STYLE: Record<WorkflowState, string> = {
  idea: 'bg-[var(--bg-subtle)] text-[var(--color-muted)] border border-[var(--color-hairline)]',
  outline:
    'bg-[#E8F0F2] text-[#20404A] dark:bg-[#1E333B] dark:text-[#98C8D4] border border-[#20404A]/15',
  draft:
    'bg-[#FDF3DF] text-[#8A5200] dark:text-[#F0B85A] dark:bg-[#3A2B14] dark:text-[#F0B85A] border border-[#8A5200]/25',
  polished:
    'bg-[#E4EFE6] text-[#245C36] dark:bg-[#1E3A26] dark:text-[#7CD196] border border-[#245C36]/20',
  podcastReady:
    'bg-[#245C36] text-white dark:bg-[#3A8C55] dark:text-white border border-transparent',
};

function WorkflowStateIcon({ state }: { state: WorkflowState }) {
  if (state === 'podcastReady') return <Headphones className="w-3 h-3 shrink-0" aria-hidden="true" />;
  if (state === 'polished') return <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />;
  if (state === 'draft') return <PenLine className="w-3 h-3 shrink-0" aria-hidden="true" />;
  if (state === 'outline') return <ListTree className="w-3 h-3 shrink-0" aria-hidden="true" />;
  return <Lightbulb className="w-3 h-3 shrink-0" aria-hidden="true" />;
}

export interface LibraryPageProps {
  uid: string;
  initialSection?: LibrarySection;
  onNavigateToWrite: () => void;
}

export default function LibraryPage({
  uid,
  initialSection = 'contents',
  onNavigateToWrite,
}: LibraryPageProps) {
  const { showToast } = useToast();
  const online = useOnlineStatus();
  const globalPlayer = useGlobalPlayerState();

  const [section, setSection] = useState<LibrarySection>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [items, setItems] = useState<ContentDoc[]>([]);
  const [cursor, setCursor] = useState<ContentsPageResult['lastCursor']>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadedAll, setLoadedAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [genres, setGenres] = useState<GenreMetaItem[]>([]);
  const [styles, setStyles] = useState<StyleMetaItem[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cachedAudioSizes, setCachedAudioSizes] = useState<Map<string, number>>(
    () => new Map()
  );

  // Filters & sort (applied on loaded items)
  const [kindFilter, setKindFilter] = useState<LibraryKindFilter>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<LibrarySortOrder>('newest');
  const [searchQuery, setSearchQuery] = useState('');

  // Detail modal
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [detailFocusPodcast, setDetailFocusPodcast] = useState(false);

  const refreshIdbSizes = useCallback(() => {
    void listCachedAudioSizes()
      .then((m) => setCachedAudioSizes(m))
      .catch(() => {});
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setLoadedAll(false);
    try {
      const [pageRes, gItems, sItems, userProf, idbMap] = await Promise.all([
        listContentsPage(uid, LIST_PAGE_SIZE, null),
        fetchGenresMeta().catch((): GenreMetaItem[] => []),
        fetchStylesMeta().catch((): StyleMetaItem[] => []),
        getUserProfile(uid).catch(() => null),
        listCachedAudioSizes().catch(() => new Map<string, number>()),
      ]);
      setItems(pageRes.items);
      setCursor(pageRes.lastCursor);
      setHasMore(pageRes.hasMore);
      if (gItems.length > 0) setGenres(gItems);
      if (sItems.length > 0) setStyles(sItems);
      setProfile(userProf);
      setCachedAudioSizes(idbMap);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Không tải được thư viện nội dung.'
      );
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (section === 'contents') {
      void loadInitial();
    }
  }, [section, loadInitial]);

  const handleLoadMore = async () => {
    if (!cursor || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await listContentsPage(uid, LIST_PAGE_SIZE, cursor);
      setItems((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        const extra = res.items.filter((d) => !seen.has(d.id));
        return [...prev, ...extra];
      });
      setCursor(res.lastCursor);
      setHasMore(res.hasMore);
      if (!res.hasMore) setLoadedAll(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không tải thêm được danh sách.',
        'error'
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLoadAll = async () => {
    if (loadingAll) return;
    setLoadingAll(true);
    try {
      const all = await listAllContents(uid);
      setItems(all);
      setCursor(null);
      setHasMore(false);
      setLoadedAll(true);
      showToast(`Đã tải toàn bộ ${all.length} mục từ đám mây.`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không tải được toàn bộ thư viện.',
        'error'
      );
    } finally {
      setLoadingAll(false);
    }
  };

  const genreNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of genres) {
      map.set(g.id, g.name);
    }
    return map;
  }, [genres]);

  const orderedGenreIds = useMemo(() => genres.map((g) => g.id), [genres]);

  const styleNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of styles) {
      map.set(s.id, s.name);
    }
    return map;
  }, [styles]);

  const visibleItems = useMemo(
    () =>
      filterAndSortLibraryItems(items, {
        kindFilter,
        genreFilter,
        sortBy,
        searchQuery,
        genreNameMap,
        styleNameMap,
      }),
    [items, kindFilter, genreFilter, sortBy, searchQuery, genreNameMap, styleNameMap]
  );

  const readyAudioIds = useMemo(() => {
    const set = new Set<string>(cachedAudioSizes.keys());
    for (const doc of items) {
      if (doc.podcast?.audioId) {
        set.add(doc.podcast.audioId);
      }
    }
    return set;
  }, [items, cachedAudioSizes]);

  const playlistCandidates = useMemo(
    () => buildPlaylistCandidates(visibleItems, readyAudioIds),
    [visibleItems, readyAudioIds]
  );

  const selectedDoc = useMemo(
    () => items.find((d) => d.id === selectedDocId) ?? null,
    [items, selectedDocId]
  );

  const handlePosterPlay = async (doc: ContentDoc) => {
    if (globalPlayer.activeDoc?.id === doc.id) {
      toggleGlobalPlayPause();
      return;
    }
    await playSingleLibraryDoc(uid, doc, playlistCandidates);
  };

  const handlePosterCreatePodcast = (doc: ContentDoc) => {
    if (!doc.text.trim()) {
      const res = openSavedContentInWriteTab(doc, { openPodcastPanel: true });
      if (!res.ok) {
        showToast(res.reason || 'Không mở được bài viết.', 'warning');
        return;
      }
      showToast('Nội dung chưa có bản thảo. Hãy tạo bản thảo trước khi đọc Podcast.', 'info');
      onNavigateToWrite();
      return;
    }
    setDetailFocusPodcast(true);
    setSelectedDocId(doc.id);
  };

  const handleStartContinuousPlayback = async () => {
    const res = await startPlaylistPlayback({
      uid,
      candidates: playlistCandidates,
    });
    if (!res.ok) {
      showToast(res.message || 'Chưa có bài nào có âm thanh hoàn chỉnh.', 'warning');
    }
  };

  const handleOpenInWrite = (doc: ContentDoc, openPodcastPanel = false) => {
    const res = openSavedContentInWriteTab(doc, { openPodcastPanel });
    if (!res.ok) {
      showToast(res.reason || 'Đang có lượt tạo văn bản.', 'warning');
      return;
    }
    setSelectedDocId(null);
    onNavigateToWrite();
  };

  const handleDocPodcastUpdated = (
    contentId: string,
    next: ContentPodcastMeta | null
  ) => {
    setItems((prev) =>
      prev.map((d) =>
        d.id === contentId ? { ...d, podcast: next ?? undefined } : d
      )
    );
    refreshIdbSizes();
  };

  const handleDocDeleted = (contentId: string) => {
    setItems((prev) => prev.filter((d) => d.id !== contentId));
    refreshIdbSizes();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">
            Thư viện
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-1">
            Toàn bộ bài viết, kịch bản, tập Podcast và từ điển Hướng đạo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={onNavigateToWrite}>
            <Sparkles className="w-4 h-4 text-[#E8B931]" aria-hidden="true" />
            <span>Tạo bài mới</span>
          </Button>
          <Segmented
            ariaLabel="Chuyển mục Thư viện"
            value={section}
            onChange={setSection}
            options={[
              { value: 'contents', label: 'Nội dung' },
              { value: 'glossary', label: 'Thuật ngữ' },
            ]}
          />
        </div>
      </div>

      {section === 'glossary' ? (
        <Suspense
          fallback={
            <Card>
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            </Card>
          }
        >
          <GlossaryPage uid={uid} embedded />
        </Suspense>
      ) : (
        <div className="space-y-4">
          {/* Controls Card */}
          <Card>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { value: 'all', label: 'Tất cả' },
                      { value: 'article', label: 'Bài viết' },
                      { value: 'podcast', label: 'Podcast' },
                    ] as const
                  ).map((opt) => (
                    <Chip
                      key={opt.value}
                      label={opt.label}
                      selected={kindFilter === opt.value}
                      onClick={() => setKindFilter(opt.value)}
                    />
                  ))}
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleStartContinuousPlayback()}
                  disabled={items.length === 0}
                >
                  <ListMusic className="w-4 h-4" aria-hidden="true" />
                  Nghe liên tục
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="relative sm:col-span-1">
                  <Search
                    className="w-4 h-4 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm không dấu…"
                    aria-label="Tìm nội dung trong thư viện"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:outline-2 focus:outline-[#245C36]"
                  />
                </div>

                <select
                  aria-label="Lọc theo thể loại"
                  value={genreFilter}
                  onChange={(e) => setGenreFilter(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                >
                  <option value="all">Mọi thể loại</option>
                  {genres.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sắp xếp danh sách"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as LibrarySortOrder)
                  }
                  className="min-h-[44px] px-3 py-2 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                >
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="genre">Sắp xếp: Theo thể loại</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
                <span>
                  Đang hiển thị {visibleItems.length}/{items.length} mục đã tải
                  {loadedAll ? ' (toàn bộ thư viện)' : ''}
                </span>
                {hasMore && !loadedAll ? (
                  <button
                    type="button"
                    onClick={() => void handleLoadAll()}
                    disabled={!online || loadingAll}
                    className="min-h-[44px] px-3 py-1 rounded-[10px] font-semibold text-[#245C36] dark:text-[#7CD196] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                  >
                    {loadingAll
                      ? 'Đang tải toàn bộ…'
                      : `Tải tất cả (~${items.length + LIST_PAGE_SIZE}+ lượt đọc)`}
                  </button>
                ) : null}
              </div>
            </div>
          </Card>

          {/* Content List */}
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : loadError ? (
            <Card>
              <EmptyState
                icon={<AlertTriangle className="w-6 h-6" aria-hidden="true" />}
                title="Không tải được thư viện"
                description={loadError}
                action={
                  <Button variant="primary" onClick={() => void loadInitial()}>
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    Thử lại
                  </Button>
                }
              />
            </Card>
          ) : items.length === 0 ? (
            <Card>
              <EmptyState
                icon={<BookOpen className="w-6 h-6" aria-hidden="true" />}
                title="Chưa có nội dung. Bắt đầu ở tab Viết"
                description="Khi bạn viết bài hoặc tạo kịch bản Podcast, nội dung sẽ tự động lưu tại đây."
                action={
                  <Button variant="primary" onClick={onNavigateToWrite}>
                    Mở tab Viết
                  </Button>
                }
              />
            </Card>
          ) : visibleItems.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Search className="w-6 h-6" aria-hidden="true" />}
                title="Không có mục phù hợp bộ lọc"
                description="Thử xóa từ khóa tìm kiếm hoặc chọn Tất cả."
                action={
                  hasMore && !loadedAll ? (
                    <Button
                      variant="secondary"
                      loading={loadingAll}
                      onClick={() => void handleLoadAll()}
                    >
                      Tải tất cả để tìm toàn bộ
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setKindFilter('all');
                        setGenreFilter('all');
                        setSearchQuery('');
                      }}
                    >
                      Xóa bộ lọc
                    </Button>
                  )
                }
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {visibleItems.map((doc) => {
                const audioId = doc.podcast?.audioId;
                const hasCloud = Boolean(audioId);
                const hasLocal = Boolean(
                  audioId && (cachedAudioSizes.get(audioId) ?? 0) > 0
                );
                const hasAnyAudio = hasCloud || hasLocal;
                const stale = isContentAudioStale(doc);
                const isPlayingThis =
                  globalPlayer.activeDoc?.id === doc.id &&
                  globalPlayer.snapshot.isPlaying;

                const title =
                  doc.title?.trim() ||
                  (doc.kind === 'podcast'
                    ? 'Tập podcast chưa đặt tên'
                    : 'Bài viết chưa đặt tên');
                const genreLabel =
                  genreNameMap.get(doc.genreId) || doc.genreId || 'Tin tức';
                const styleLabel = styleNameMap.get(doc.styleId) || '';
                const excerpt = markdownToPlainText(doc.text || doc.idea || '');
                const dateStr = doc.updatedAt ? formatDateVi(doc.updatedAt) : '';
                const wfState: WorkflowState =
                  doc.workflowState ?? DEFAULT_WORKFLOW_STATE;
                const wfMeta = WORKFLOW_STATE_META[wfState];

                return (
                  <article
                    key={doc.id}
                    onClick={() => {
                      setDetailFocusPodcast(false);
                      setSelectedDocId(doc.id);
                    }}
                    className="card-surface p-3.5 flex items-stretch gap-3 cursor-pointer hover:ring-2 hover:ring-[#245C36]/30 transition-all duration-150"
                  >
                    <ContentPoster
                      doc={doc}
                      orderedGenreIds={orderedGenreIds}
                      hasAudio={hasAnyAudio}
                      isCurrentlyPlaying={isPlayingThis}
                      onPlayAudio={() => void handlePosterPlay(doc)}
                      onCreatePodcast={() => handlePosterCreatePodcast(doc)}
                    />

                    {/* Right info area — strict P8-A compliance: info + status icons only, NO action buttons */}
                    <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="font-article-title text-[17px] font-bold text-[var(--color-ink)] leading-snug line-clamp-2">
                            {title}
                          </h2>

                          {hasAnyAudio ? (
                            <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                              {hasCloud ? (
                                <span
                                  title="Đã lưu trên đám mây"
                                  aria-label="Đã lưu trên đám mây"
                                  className="text-[#245C36] dark:text-[#7CD196]"
                                >
                                  <Cloud className="w-4 h-4" aria-hidden="true" />
                                </span>
                              ) : null}
                              {hasLocal ? (
                                <span
                                  title="Đã lưu trên máy"
                                  aria-label="Đã lưu trên máy"
                                  className="text-[#8A5200] dark:text-[#F0B85A]"
                                >
                                  <ArrowDownToLine
                                    className="w-4 h-4"
                                    aria-hidden="true"
                                  />
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${WORKFLOW_BADGE_STYLE[wfState]}`}
                          >
                            <WorkflowStateIcon state={wfState} />
                            <span>{wfMeta.shortLabel}</span>
                          </span>
                          <span className="text-xs text-[var(--color-muted)]">
                            {genreLabel}
                            {styleLabel ? ` · ${styleLabel}` : ''}
                          </span>
                        </div>
                      </div>

                      <p className="text-[13px] text-[var(--color-muted)] line-clamp-2 leading-relaxed">
                        {excerpt || 'Chưa có nội dung bản thảo.'}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-muted)]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {dateStr ? <span>{dateStr}</span> : null}
                          {profile?.penName ? (
                            <span>· {profile.penName}</span>
                          ) : null}
                        </div>

                        {stale ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#8A5200] dark:text-[#F0B85A]">
                            <AlertTriangle
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            Nội dung đã sửa sau khi tạo giọng
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}

              {hasMore && !loadedAll ? (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loadingMore}
                    disabled={!online}
                    onClick={() => void handleLoadMore()}
                  >
                    Tải thêm ({LIST_PAGE_SIZE} mục)
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={loadingAll}
                    disabled={!online}
                    onClick={() => void handleLoadAll()}
                  >
                    Tải tất cả (~{items.length + LIST_PAGE_SIZE}+ lượt đọc)
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      <ContentDetailSheet
        open={Boolean(selectedDoc)}
        uid={uid}
        doc={selectedDoc}
        profile={profile}
        genreNameMap={genreNameMap}
        styleNameMap={styleNameMap}
        online={online}
        initialFocusPodcast={detailFocusPodcast}
        onClose={() => {
          setSelectedDocId(null);
          setDetailFocusPodcast(false);
        }}
        onOpenInWrite={handleOpenInWrite}
        onDocPodcastUpdated={handleDocPodcastUpdated}
        onDocDeleted={handleDocDeleted}
      />
    </div>
  );
}
