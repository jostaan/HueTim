import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import { BASE_SPEED } from '../config/app.ts';
import {
  closeAndFreeGlobalPlayer,
  playNextInQueue,
  playPreviousInQueue,
  playQueueIndex,
  seekByDeltaMs,
  seekGlobalToMs,
  setGlobalFullSheetOpen,
  setGlobalPlaybackRate,
  setGlobalPlayerMinimized,
  toggleGlobalPlayPause,
  useGlobalPlayerState,
} from '../services/globalPlayer.ts';
import type { ContentDoc } from '../services/store.ts';
import { findNextPlayableIndex } from '../utils/libraryFilter.ts';
import { estimateTtsSegmentsCount } from '../utils/shareFormat.ts';
import { BottomSheet } from './ui/BottomSheet.tsx';
import { Button } from './ui/Button.tsx';

function formatTimeMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface MiniPlayerBarProps {
  genreNameMap?: ReadonlyMap<string, string>;
  onOpenCreatePodcastForDoc?: (doc: ContentDoc) => void;
}

export function MiniPlayerBar({
  genreNameMap,
  onOpenCreatePodcastForDoc,
}: MiniPlayerBarProps) {
  const state = useGlobalPlayerState();
  const [showQueue, setShowQueue] = useState(true);

  const hasActive = Boolean(state.activeDoc);
  const isMinimized = state.isMinimized;

  // Keep --player-h synchronized on :root for scroll-region padding
  useEffect(() => {
    const heightValue = !hasActive
      ? '0px'
      : isMinimized
        ? '52px'
        : '62px';
    document.documentElement.style.setProperty('--player-h', heightValue);
    return () => {
      document.documentElement.style.setProperty('--player-h', '0px');
    };
  }, [hasActive, isMinimized]);

  if (!state.activeDoc) {
    return null;
  }

  const doc = state.activeDoc;
  const snap = state.snapshot;
  const title = doc.title?.trim() || 'Podcast Tòa soạn HUỆ TÍM';
  const durationMs = Math.max(0, snap.totalDurationMs);
  const currentMs = Math.min(durationMs, Math.max(0, snap.currentTimeMs));
  const progressPct =
    durationMs > 0 ? Math.min(100, Math.round((currentMs / durationMs) * 100)) : 0;

  const hasPrevPlayable =
    findNextPlayableIndex(state.queue, state.currentIndex, -1) !== null;
  const hasNextPlayable =
    findNextPlayableIndex(state.queue, state.currentIndex, 1) !== null;

  return (
    <>
      {isMinimized ? (
        <div className="fixed z-35 right-3 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-4 md:right-4">
          <div className="inline-flex items-center gap-1 rounded-full bg-[#245C36] dark:bg-[#1E4F2E] text-white shadow-lg border border-white/15 px-1.5 py-0.5">
            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng podcast' : 'Phát podcast'}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-white/15 transition-colors cursor-pointer"
            >
              {state.loadingTrack ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : snap.isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setGlobalPlayerMinimized(false)}
              className="min-h-[44px] pr-2.5 flex items-center gap-1.5 text-xs font-semibold max-w-[170px] cursor-pointer"
            >
              <span className="truncate">{title}</span>
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <aside
          aria-label="Trình phát Podcast thu gọn"
          className="fixed z-35 left-0 right-0 bottom-[calc(64px+env(safe-area-inset-bottom,0px))] md:left-auto md:right-4 md:bottom-4 md:w-[410px] bg-[var(--bg-card)] border-t md:border border-[var(--color-hairline)] md:rounded-[16px] shadow-xl overflow-hidden"
        >
          {/* Progress strip */}
          <div className="h-[4px] w-full bg-[var(--bg-subtle)]">
            <div
              className="h-full bg-[#245C36] dark:bg-[#49A668] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="h-[58px] px-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng' : 'Tiếp tục phát'}
              className="min-w-[44px] min-h-[44px] rounded-[12px] bg-[#245C36] dark:bg-[#3A8C55] text-white flex items-center justify-center shrink-0 hover:bg-[#1B4729] transition-colors cursor-pointer active:scale-95"
            >
              {state.loadingTrack ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : snap.isPlaying ? (
                <Pause className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Play className="w-5 h-5 translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setGlobalFullSheetOpen(true)}
              aria-label="Mở trình phát đầy đủ"
              className="flex-1 min-w-0 min-h-[44px] px-1 flex flex-col justify-center text-left cursor-pointer"
            >
              <p className="text-sm font-semibold text-[var(--color-ink)] truncate leading-snug">
                {title}
              </p>
              <p className="text-xs text-[var(--color-muted)] tabular-nums truncate">
                {state.error
                  ? state.error
                  : state.loadingTrack
                    ? 'Đang nạp âm thanh…'
                    : `${formatTimeMs(currentMs)} / ${formatTimeMs(durationMs)}${
                        state.queue.length > 1
                          ? ` · Bài ${state.currentIndex + 1}/${state.queue.length}`
                          : ''
                      }`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setGlobalPlayerMinimized(true)}
              aria-label="Ẩn thanh phát (vẫn tiếp tục phát)"
              title="Ẩn thanh phát"
              className="min-w-[44px] min-h-[44px] rounded-[10px] text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={closeAndFreeGlobalPlayer}
              aria-label="Đóng trình phát và dừng phát"
              title="Đóng trình phát"
              className="min-w-[44px] min-h-[44px] rounded-[10px] text-[var(--color-muted)] hover:bg-[#B42A1B]/10 hover:text-[#B42A1B] dark:hover:text-[#FF8A7A] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}

      {/* Full Player BottomSheet */}
      <BottomSheet
        open={state.isOpenFullSheet}
        onClose={() => setGlobalFullSheetOpen(false)}
        title="Trình phát Podcast"
      >
        <div className="space-y-5">
          <div className="p-4 rounded-[16px] bg-[var(--bg-subtle)] border border-[var(--color-hairline)] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
              <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {genreNameMap?.get(doc.genreId) ?? 'Podcast Hướng đạo'}
              </span>
            </div>
            <h3 className="font-article-title text-xl font-bold text-[var(--color-ink)] leading-snug">
              {title}
            </h3>
            {state.error ? (
              <p className="text-xs font-medium text-[#B42A1B] dark:text-[#FF8A7A]">
                {state.error}
              </p>
            ) : null}
          </div>

          {/* Scrubber */}
          <div className="space-y-2">
            <input
              type="range"
              min={0}
              max={Math.max(1000, durationMs)}
              value={Math.min(Math.max(1000, durationMs), currentMs)}
              onChange={(e) => void seekGlobalToMs(Number(e.target.value))}
              aria-label="Vị trí phát"
              className="w-full h-2 accent-[#245C36] cursor-pointer"
            />
            <div className="flex items-center justify-between text-xs font-medium text-[var(--color-muted)] tabular-nums">
              <span>{formatTimeMs(currentMs)}</span>
              <span>
                {snap.totalSegmentsCount > 1
                  ? `Đoạn ${snap.activeSegmentIndex + 1}/${snap.totalSegmentsCount}`
                  : null}
              </span>
              <span>{formatTimeMs(durationMs)}</span>
            </div>
          </div>

          {/* Transport buttons */}
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={!hasPrevPlayable}
              onClick={() => void playPreviousInQueue()}
              aria-label="Bài trước"
              className="min-w-[46px] min-h-[46px] rounded-[12px] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipBack className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void seekByDeltaMs(-15000)}
              aria-label="Tua lùi 15 giây"
              className="min-w-[48px] min-h-[46px] px-2.5 rounded-[12px] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>15s</span>
            </button>

            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng' : 'Phát'}
              className="w-16 h-16 rounded-full bg-[#245C36] dark:bg-[#3A8C55] text-white hover:bg-[#1B4729] flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer"
            >
              {state.loadingTrack ? (
                <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
              ) : snap.isPlaying ? (
                <Pause className="w-7 h-7" aria-hidden="true" />
              ) : (
                <Play className="w-7 h-7 translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void seekByDeltaMs(15000)}
              aria-label="Tua tới 15 giây"
              className="min-w-[48px] min-h-[46px] px-2.5 rounded-[12px] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>15s</span>
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={!hasNextPlayable}
              onClick={() => void playNextInQueue()}
              aria-label="Bài tiếp theo"
              className="min-w-[46px] min-h-[46px] rounded-[12px] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipForward className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Playback Speed */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--color-hairline)]">
            <span className="text-xs font-semibold text-[var(--color-muted)]">
              Tốc độ đọc:
            </span>
            <div className="flex flex-wrap gap-2">
              {[0.95, BASE_SPEED, 1.25, 1.5].map((rate) => {
                const selected = Math.abs(snap.playbackRate - rate) < 0.001;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setGlobalPlaybackRate(rate)}
                    className={`min-h-[44px] px-3 py-1 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#245C36] text-white dark:bg-[#3A8C55]'
                        : 'bg-[var(--bg-subtle)] text-[var(--color-ink)] border border-[var(--color-hairline)]'
                    }`}
                  >
                    {rate === BASE_SPEED ? `${rate}× (chuẩn)` : `${rate}×`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playlist Queue */}
          {state.queue.length > 0 ? (
            <div className="pt-3 border-t border-[var(--color-hairline)] space-y-2">
              <button
                type="button"
                onClick={() => setShowQueue((p) => !p)}
                className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-[var(--color-ink)] cursor-pointer"
              >
                <span>
                  Danh sách phát ({state.queue.filter((q) => q.hasCompleteAudio).length}/
                  {state.queue.length} mục đã có giọng)
                </span>
                {showQueue ? (
                  <ChevronUp className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                )}
              </button>

              {showQueue ? (
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {state.queue.map((cand, idx) => {
                    const isCurrent = idx === state.currentIndex;
                    const itemTitle = cand.doc.title?.trim() || 'Chưa đặt tên';
                    const estCalls = Math.max(
                      1,
                      estimateTtsSegmentsCount(cand.doc.text || cand.doc.idea)
                    );

                    if (cand.hasCompleteAudio) {
                      return (
                        <button
                          key={cand.doc.id}
                          type="button"
                          onClick={() => void playQueueIndex(idx)}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-[12px] border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'border-[#245C36] bg-[var(--color-primary-soft)] text-[#245C36] dark:text-[#7CD196]'
                              : 'border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          <span className="text-xs font-semibold truncate">
                            {idx + 1}. {itemTitle}
                          </span>
                          {isCurrent ? (
                            <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={cand.doc.id}
                        className="px-3.5 py-2.5 rounded-[12px] border border-dashed border-[var(--color-hairline)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-xs text-[var(--color-muted)] truncate flex-1 min-w-[140px]">
                          {idx + 1}. {itemTitle} (chưa tạo giọng)
                        </span>
                        {onOpenCreatePodcastForDoc ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setGlobalFullSheetOpen(false);
                              onOpenCreatePodcastForDoc(cand.doc);
                            }}
                          >
                            Tạo giọng đọc (≈ {estCalls} lượt TTS)
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="pt-2 flex justify-end gap-2.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setGlobalPlayerMinimized(true)}
            >
              Ẩn thanh phát
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={closeAndFreeGlobalPlayer}
            >
              Dừng &amp; đóng
            </Button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
