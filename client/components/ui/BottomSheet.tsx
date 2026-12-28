import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-[2px] transition-opacity duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="w-full md:max-w-lg max-h-[88dvh] bg-[var(--bg-card)] text-[var(--color-ink)] rounded-t-[20px] md:rounded-[16px] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)] border border-[var(--color-hairline)]"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="md:hidden pt-2.5 flex justify-center" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-[var(--color-hairline)]" />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-hairline)]">
          <h2 className="font-article-title text-lg font-bold text-[var(--color-ink)] truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-[#245C36] transition-colors duration-150 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto overscroll-contain flex-1">
          {children}
        </div>
        {footer ? (
          <div className="px-4 py-3 border-t border-[var(--color-hairline)] bg-[var(--bg-card)] flex flex-wrap justify-end gap-2">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
