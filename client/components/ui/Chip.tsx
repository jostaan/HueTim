import type { ReactNode } from 'react';
import { KeyRound } from 'lucide-react';

export interface ChipProps {
  label: string;
  colorIndex?: number;
  selected?: boolean;
  onClick?: () => void;
  icon?: ReactNode;
  className?: string;
}

const CHIP_TONE_CLASSES: readonly string[] = [
  'bg-[#E4EFE6] text-[#1B241E] border-[#245C36]/15 hover:bg-[#D7E8DA] dark:bg-[#1E3324] dark:text-[#CBEAD2] dark:border-[#7CD196]/25 dark:hover:bg-[#25402D]',
  'bg-[#FDF3DF] text-[#8A5200] border-[#8A5200]/20 hover:bg-[#F9E7C2] dark:bg-[#3A2B14] dark:text-[#F5CC84] dark:border-[#F0B85A]/25 dark:hover:bg-[#493618]',
  'bg-[#E8F0F2] text-[#20404A] border-[#20404A]/15 hover:bg-[#DAE7EB] dark:bg-[#1D3138] dark:text-[#B4DCE6] dark:border-[#98C8D4]/25 dark:hover:bg-[#243E47]',
];

function getChipToneClass(colorIndex: number): string {
  const safeIndex = Math.abs(Math.floor(colorIndex)) % CHIP_TONE_CLASSES.length;
  return CHIP_TONE_CLASSES[safeIndex];
}

export function Chip({
  label,
  colorIndex = 0,
  selected = false,
  onClick,
  icon,
  className = '',
}: ChipProps) {
  const toneClass = getChipToneClass(colorIndex);

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full border text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245C36] cursor-pointer ${
          selected
            ? 'bg-[#245C36] text-white border-[#245C36] dark:bg-[#3A8C55] dark:border-[#3A8C55]'
            : toneClass
        } ${className}`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${toneClass} ${className}`}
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
          ? 'bg-[#FDF3DF] text-[#8A5200] border border-[#8A5200]/25 dark:bg-[#332713] dark:text-[#F2BE6B]'
          : 'bg-[#E4EFE6] text-[#245C36] border border-[#245C36]/25 dark:bg-[#213828] dark:text-[#A4D9B5]'
      }`}
    >
      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
