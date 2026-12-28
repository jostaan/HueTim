import { Feather, Headphones, Pause, Play } from 'lucide-react';
import type { ContentDoc } from '../services/store.ts';
import { getGenrePosterTheme } from '../utils/shareFormat.ts';

export interface ContentPosterProps {
  doc: ContentDoc;
  orderedGenreIds: readonly string[];
  hasAudio: boolean;
  isCurrentlyPlaying: boolean;
  onPlayAudio: () => void;
  onCreatePodcast: () => void;
}

export function ContentPoster({
  doc,
  orderedGenreIds,
  hasAudio,
  isCurrentlyPlaying,
  onPlayAudio,
  onCreatePodcast,
}: ContentPosterProps) {
  const theme = getGenrePosterTheme(doc.genreId || 'bc1-tin', orderedGenreIds);
  const displayTitle =
    doc.title?.trim() ||
    (doc.kind === 'podcast' ? 'Tập podcast chưa đặt tên' : 'Bài viết chưa đặt tên');

  return (
    <div
      className="relative w-[88px] h-[120px] shrink-0 rounded-[12px] overflow-hidden select-none shadow-sm flex flex-col justify-between p-2"
      style={{
        backgroundColor: theme.bg,
        color: theme.text,
      }}
    >
      {/* Pure SVG decorative motif — zero external images or emoji */}
      <svg
        viewBox="0 0 88 120"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-15"
        aria-hidden="true"
      >
        <circle cx="78" cy="14" r="26" fill={theme.accent} />
        <path
          d="M0 98 Q28 80 56 102 T88 94 L88 120 L0 120 Z"
          fill={theme.text}
        />
      </svg>

      {/* Top icon + title */}
      <div className="relative z-10 min-w-0 flex flex-col gap-1">
        <div className="flex items-center justify-between">
          {doc.kind === 'podcast' || hasAudio ? (
            <Headphones className="w-3.5 h-3.5 shrink-0 opacity-90" aria-hidden="true" />
          ) : (
            <Feather className="w-3.5 h-3.5 shrink-0 opacity-90" aria-hidden="true" />
          )}
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: theme.accent }}
            aria-hidden="true"
          />
        </div>

        <p className="font-article-title text-[11px] font-bold leading-[1.25] line-clamp-3 break-words">
          {displayTitle}
        </p>
      </div>

      {/* Primary poster action */}
      {hasAudio ? (
        <div className="relative z-10 flex items-center justify-center pb-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayAudio();
            }}
            aria-label={isCurrentlyPlaying ? `Tạm dừng ${displayTitle}` : `Nghe ${displayTitle}`}
            className="w-11 h-11 rounded-full flex items-center justify-center bg-[#1F1535]/85 text-white border border-white/75 shadow-md hover:scale-105 active:scale-95 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
          >
            {isCurrentlyPlaying ? (
              <Pause className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Play className="w-5 h-5 translate-x-[1px]" aria-hidden="true" />
            )}
          </button>
        </div>
      ) : (
        <div className="relative z-10 -mx-1 -mb-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreatePodcast();
            }}
            style={{
              backgroundColor: 'var(--poster-cta-bg)',
              borderColor: 'var(--poster-cta-border)',
              color: 'var(--poster-cta-text)',
            }}
            className="w-full min-h-[44px] px-1.5 py-1 rounded-[8px] border text-[11px] font-bold leading-tight flex items-center justify-center text-center shadow-sm transition-opacity duration-150 hover:opacity-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#1F1535] cursor-pointer"
          >
            Tạo Podcast
          </button>
        </div>
      )}
    </div>
  );
}
