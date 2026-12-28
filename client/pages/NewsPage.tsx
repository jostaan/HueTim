import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Newspaper,
  PenLine,
  RefreshCw,
} from 'lucide-react';
import { formatDateVi } from '../../shared/vi.ts';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { EmptyState } from '../components/ui/EmptyState.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';
import {
  fetchTrendingFeed,
  type TrendingFeedItem,
} from '../services/api.ts';
import { prepareNewWriteDraftFromNews } from '../services/ideasCache.ts';

type FeedSourceKey = 'hdvn' | 'scout';

export interface NewsPageProps {
  onNavigateToWrite: () => void;
}

export default function NewsPage({ onNavigateToWrite }: NewsPageProps) {
  const { showToast } = useToast();
  const online = useOnlineStatus();

  const [source, setSource] = useState<FeedSourceKey>('hdvn');
  const [items, setItems] = useState<TrendingFeedItem[]>([]);
  const [sourceName, setSourceName] = useState('HĐVN (hdvn.info)');
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (src: FeedSourceKey, refresh = false) => {
      if (!navigator.onLine) {
        setLoading(false);
        setErrorMsg('Đang ngoại tuyến, chưa tải được bản tin mới.');
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchTrendingFeed(src, refresh);
        setItems(res.items);
        setSourceName(res.sourceName);
        setFetchedAt(res.fetchedAt);
        if (res.items.length === 0 && res.note) {
          setErrorMsg(res.note);
        }
      } catch (err) {
        setItems([]);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Không tải được nguồn tin lúc này.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadFeed(source, false);
  }, [source, loadFeed]);

  const handleWriteFromNews = (item: TrendingFeedItem) => {
    const res = prepareNewWriteDraftFromNews(
      {
        title: item.title,
        source: item.sourceName || sourceName,
      },
      'article'
    );
    if (!res.ok) {
      showToast(res.reason || 'Không mở được bản nháp mới.', 'warning');
      return;
    }
    showToast('Đã điền tiêu đề & nguồn tham khảo vào tab Viết.', 'success');
    onNavigateToWrite();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">
            Tin Hướng đạo
          </h1>
          <p className="text-sm text-[var(--color-muted)] mt-0.5">
            Theo dõi bản tin RSS chính thức để lấy cảm hứng viết bài mới (không sao chép nội dung gốc).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            ariaLabel="Chọn nguồn tin RSS"
            value={source}
            onChange={setSource}
            options={[
              { value: 'hdvn', label: 'HĐVN' },
              { value: 'scout', label: 'WOSM' },
            ]}
          />

          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            disabled={!online}
            onClick={() => void loadFeed(source, true)}
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Làm mới
          </Button>
        </div>
      </div>

      {fetchedAt && items.length > 0 ? (
        <p className="text-xs text-[var(--color-muted)]">
          Nguồn: <strong>{sourceName}</strong> · Cập nhật {formatDateVi(fetchedAt)}
        </p>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : errorMsg && items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<AlertTriangle className="w-6 h-6" aria-hidden="true" />}
            title="Chưa lấy được tin từ nguồn này"
            description={errorMsg}
            action={
              <div className="flex flex-wrap gap-2">
                {source !== 'hdvn' ? (
                  <Button variant="primary" onClick={() => setSource('hdvn')}>
                    Chuyển sang tin HĐVN
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  disabled={!online}
                  onClick={() => void loadFeed(source, true)}
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  Thử lại
                </Button>
              </div>
            }
          />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Newspaper className="w-6 h-6" aria-hidden="true" />}
            title="Chưa có tin nào"
            description="Nguồn tin hiện chưa trả về mục mới."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const dateStr = item.publishedAt
              ? formatDateVi(item.publishedAt)
              : '';
            return (
              <Card key={item.id}>
                <article className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
                      <span className="font-semibold text-[#245C36] dark:text-[#7CD196]">
                        {item.sourceName || sourceName}
                      </span>
                      {dateStr ? <span>· {dateStr}</span> : null}
                    </div>
                    <h2 className="font-article-title text-[17px] font-bold text-[var(--color-ink)] leading-snug">
                      {item.title}
                    </h2>
                  </div>

                  {item.excerpt ? (
                    <p className="text-sm text-[var(--color-muted)] line-clamp-2 leading-relaxed">
                      {item.excerpt}
                    </p>
                  ) : null}

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleWriteFromNews(item)}
                    >
                      <PenLine className="w-4 h-4" aria-hidden="true" />
                      Viết bài từ tin này
                    </Button>

                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--bg-subtle)]"
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      Mở bài gốc
                    </a>
                  </div>
                </article>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
