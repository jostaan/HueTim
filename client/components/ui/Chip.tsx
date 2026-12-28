import type { ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { getChipColors } from '../../config/app.ts';

export interface ChipProps {
  label: string;
  colorIndex?: number;
  selected?: boolean;
  onClick?: () => void;
  icon?: ReactNode;
  className?: string;
}

export function Chip({
  label,
  colorIndex = 0,
  selected = false,
  onClick,
  icon,
  className = '',
}: ChipProps) {
  const palette = getChipColors(colorIndex);
  const style = onClick
    ? selected
      ? { backgroundColor: '#622599', color: '#FFFFFF' }
      : { backgroundColor: palette.bg, color: palette.text }
    : { backgroundColor: palette.bg, color: palette.text };

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        style={style}
        className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#622599] cursor-pointer ${className}`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span
      style={style}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 ${className}`}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function KeySlotChip({ keySlot }: { keySlot: number | 'sys' }) {
  const label = keySlot === 'sys' ? 'Key hệ thống' : `Key số ${keySlot}`;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 ${
        keySlot === 'sys'
          ? 'bg-[#DD7500] text-[#1F1535]'
          : 'bg-[#F4EEF9] text-[#622599] border border-[#622599]/25'
      }`}
    >
      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
