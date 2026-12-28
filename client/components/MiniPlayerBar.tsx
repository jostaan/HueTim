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
        ? '48px'
        : '54px';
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
        <div className="fixed z-35 right-3 bottom-[calc(60px+env(safe-area-inset-bottom,0px))] md:bottom-4 md:right-4">
          <div className="inline-flex items-center gap-1 rounded-full bg-[#622599] text-white shadow-lg border border-white/20 px-1.5 py-0.5">
            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng podcast' : 'Phát podcast'}
              className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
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
              className="min-h-[44px] pr-2.5 flex items-center gap-1.5 text-xs font-semibold max-w-[160px] cursor-pointer"
            >
              <span className="truncate">{title}</span>
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <aside
          aria-label="Trình phát Podcast thu gọn"
          className="fixed z-35 left-0 right-0 bottom-[calc(56px+env(safe-area-inset-bottom,0px))] md:left-auto md:right-4 md:bottom-4 md:w-[400px] bg-white border-t md:border border-[#622599]/25 md:rounded-[14px] shadow-lg overflow-hidden"
        >
          {/* Thin top progress strip */}
          <div className="h-[3px] w-full bg-[#F4EEF9]">
            <div
              className="h-full bg-[#622599] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="h-[50px] px-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng' : 'Tiếp tục phát'}
              className="min-w-[44px] min-h-[44px] rounded-[10px] bg-[#622599] text-white flex items-center justify-center shrink-0 hover:bg-[#511E80] cursor-pointer"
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
              className="flex-1 min-w-0 min-h-[44px] px-1.5 flex flex-col justify-center text-left cursor-pointer"
            >
              <p className="text-sm font-semibold text-[#1F1535] truncate">
                {title}
              </p>
              <p className="text-[11px] text-[#5A5A5A] tabular-nums truncate">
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
              className="min-w-[44px] min-h-[44px] rounded-[10px] text-[#5A5A5A] hover:bg-[#F4EEF9] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={closeAndFreeGlobalPlayer}
              aria-label="Đóng trình phát và dừng phát"
              title="Đóng trình phát"
              className="min-w-[44px] min-h-[44px] rounded-[10px] text-[#5A5A5A] hover:bg-[#F4EEF9] hover:text-[#C42F1C] flex items-center justify-center shrink-0 cursor-pointer"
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
        <div className="space-y-4">
          <div className="p-4 rounded-[14px] bg-[#F4EEF9] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#622599]">
              <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {genreNameMap?.get(doc.genreId) ?? 'Podcast Hướng đạo'}
              </span>
            </div>
            <h3 className="font-article-title text-lg font-bold text-[#1F1535] leading-snug">
              {title}
            </h3>
            {state.error ? (
              <p className="text-xs font-medium text-[#C42F1C]">{state.error}</p>
            ) : null}
          </div>

          {/* Scrubber */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={Math.max(1000, durationMs)}
              value={Math.min(Math.max(1000, durationMs), currentMs)}
              onChange={(e) => void seekGlobalToMs(Number(e.target.value))}
              aria-label="Vị trí phát"
              className="w-full accent-[#622599] cursor-pointer"
            />
            <div className="flex items-center justify-between text-xs text-[#5A5A5A] tabular-nums">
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
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={!hasPrevPlayable}
              onClick={() => void playPreviousInQueue()}
              aria-label="Bài trước"
              className="min-w-[44px] min-h-[44px] rounded-[12px] text-[#1F1535] hover:bg-[#F4EEF9] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <SkipBack className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void seekByDeltaMs(-15000)}
              aria-label="Tua lùi 15 giây"
              className="min-w-[44px] min-h-[44px] px-2 rounded-[12px] text-[#1F1535] hover:bg-[#F4EEF9] flex items-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>15s</span>
            </button>

            <button
              type="button"
              onClick={toggleGlobalPlayPause}
              aria-label={snap.isPlaying ? 'Tạm dừng' : 'Phát'}
              className="w-14 h-14 rounded-full bg-[#622599] text-white hover:bg-[#511E80] flex items-center justify-center shadow-md cursor-pointer"
            >
              {state.loadingTrack ? (
                <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
              ) : snap.isPlaying ? (
                <Pause className="w-6 h-6" aria-hidden="true" />
              ) : (
                <Play className="w-6 h-6 translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void seekByDeltaMs(15000)}
              aria-label="Tua tới 15 giây"
              className="min-w-[44px] min-h-[44px] px-2 rounded-[12px] text-[#1F1535] hover:bg-[#F4EEF9] flex items-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <span>15s</span>
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={!hasNextPlayable}
              onClick={() => void playNextInQueue()}
              aria-label="Bài tiếp theo"
              className="min-w-[44px] min-h-[44px] rounded-[12px] text-[#1F1535] hover:bg-[#F4EEF9] disabled:opacity-35 flex items-center justify-center cursor-pointer"
            >
              <SkipForward className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Playback Speed */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#999999]/20">
            <span className="text-xs font-semibold text-[#5A5A5A]">
              Tốc độ đọc:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[0.95, BASE_SPEED, 1.25, 1.5].map((rate) => {
                const selected = Math.abs(snap.playbackRate - rate) < 0.001;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setGlobalPlaybackRate(rate)}
                    className={`min-h-[44px] px-3 py-1 rounded-[10px] text-xs font-semibold cursor-pointer ${
                      selected
                        ? 'bg-[#622599] text-white'
                        : 'bg-[#F4EEF9] text-[#1F1535]'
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
            <div className="pt-2 border-t border-[#999999]/20 space-y-2">
              <button
                type="button"
                onClick={() => setShowQueue((p) => !p)}
                className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-[#1F1535] cursor-pointer"
              >
                <span>
                  Danh sách phát ({state.queue.filter((q) => q.hasCompleteAudio).length}/
                  {state.queue.length} mục đã có giọng)
                </span>
                {showQueue ? (
                  <ChevronUp className="w-4 h-4 text-[#622599]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#622599]" aria-hidden="true" />
                )}
              </button>

              {showQueue ? (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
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
                          className={`w-full min-h-[44px] px-3 py-2 rounded-[10px] border text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isCurrent
                              ? 'border-[#622599] bg-[#F4EEF9] text-[#622599]'
                              : 'border-[#999999]/20 bg-white text-[#1F1535] hover:bg-[#F4EEF9]/50'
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
                        className="px-3 py-2 rounded-[10px] border border-dashed border-[#999999]/30 bg-[#FAF8FC] flex flex-wrap items-center justify-between gap-2 opacity-80"
                      >
                        <span className="text-xs text-[#5A5A5A] truncate flex-1 min-w-[140px]">
                          {idx + 1}. {itemTitle} (chưa tạo giọng)
                        </span>
                        {onOpenCreatePodcastForDoc ? (
                          <Button
                            variant="accent"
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

          <div className="pt-2 flex justify-end gap-2">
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
