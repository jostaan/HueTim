import React from 'react';
import { Smile, HeartHandshake, Mic2, Pause, Sparkles } from 'lucide-react';

export interface ExpressionTagItem {
  tag: string;
  label: string;
  description: string;
}

export interface ExpressionCategory {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tags: ExpressionTagItem[];
}

export const EXPRESSION_CATEGORIES: readonly ExpressionCategory[] = [
  {
    id: 'laugh',
    label: 'Cười',
    icon: Smile,
    tags: [
      { tag: '<chuckle>', label: 'Cười khẽ', description: 'Cười mỉm, hóm hỉnh duyên dáng' },
      { tag: '<laugh>', label: 'Cười tươi', description: 'Tiếng cười tự nhiên, sảng khoái' },
      { tag: '<snicker>', label: 'Cười thầm', description: 'Cười khẩy nhẹ hoặc trêu chọc' },
    ],
  },
  {
    id: 'emotion',
    label: 'Cảm xúc',
    icon: HeartHandshake,
    tags: [
      { tag: '<sigh>', label: 'Thở dài', description: 'Tiếng thở dài lắng đọng' },
      { tag: '<sob>', label: 'Nghẹn ngào', description: 'Bật khóc, nghẹn ngào xúc động' },
      { tag: '<whimper>', label: 'Thút thít', description: 'Tiếng khóc nhỏ van xin' },
    ],
  },
  {
    id: 'diction',
    label: 'Đài từ',
    icon: Mic2,
    tags: [
      { tag: '<whispers>', label: 'Thì thầm', description: 'Giọng đọc thì thầm, bí ẩn' },
      { tag: '<breath>', label: 'Lấy hơi', description: 'Tiếng lấy hơi nhẹ điện ảnh' },
      { tag: '<exhales>', label: 'Thở ra', description: 'Tiếng thở nhẹ cuối câu' },
      { tag: '<gasp>', label: 'Sửng sốt', description: 'Tiếng giật mình sửng sốt' },
      { tag: '<tsk>', label: 'Chép miệng', description: 'Chép miệng hoặc nhắc nhở nhẹ' },
    ],
  },
  {
    id: 'pause',
    label: 'Ngắt nhịp',
    icon: Pause,
    tags: [
      { tag: '<short pause>', label: 'Nghỉ ngắn', description: 'Khoảng lặng ngắn (~0.5s)' },
      { tag: '<long pause>', label: 'Nghỉ dài', description: 'Khoảng lặng kịch tính (~1.5s)' },
    ],
  },
];

export interface ExpressionToolbarProps {
  disabled?: boolean;
  onInsertTag: (tag: string) => void;
  onPreviewSpoken?: () => void;
  activeView?: 'edit' | 'spoken' | 'preview';
}

export function ExpressionToolbar({
  disabled = false,
  onInsertTag,
}: ExpressionToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-[10px] bg-[#F4EEF9]/80 border border-[#622599]/20 text-xs text-[#1F1535]">
      <div className="flex items-center gap-1 text-[#622599] font-semibold text-[11px] uppercase tracking-wider shrink-0 mr-1">
        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Chèn biểu cảm:</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 flex-1">
        {EXPRESSION_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <div key={cat.id} className="flex items-center gap-1 bg-white/90 px-1.5 py-0.5 rounded-[6px] border border-[#999999]/30">
              <span className="flex items-center gap-0.5 text-[10px] font-semibold text-[#5A5A5A] uppercase">
                <Icon className="w-3 h-3 text-[#622599]" aria-hidden="true" />
                <span>{cat.label}:</span>
              </span>
              <div className="flex items-center gap-0.5">
                {cat.tags.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    disabled={disabled}
                    title={`${item.tag} — ${item.description}`}
                    aria-label={`Chèn thẻ ${item.label} (${item.tag})`}
                    onClick={() => onInsertTag(item.tag)}
                    className="min-h-[30px] px-2 py-0.5 rounded text-[11px] font-medium bg-[#FAF8FC] hover:bg-[#622599] hover:text-white border border-[#999999]/30 transition-colors cursor-pointer text-[#1F1535] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
