export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--color-hairline)] rounded-[14px]"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`min-h-[44px] px-3.5 py-2 rounded-[10px] text-sm font-semibold whitespace-nowrap shrink-0 transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245C36] cursor-pointer ${
              active
                ? 'bg-[#245C36] text-white shadow-xs dark:bg-[#3A8C55]'
                : 'text-[var(--color-ink)] hover:bg-[var(--bg-card)]/75'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
