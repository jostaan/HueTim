import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-9 px-4">
      {icon ? (
        <div className="w-14 h-14 rounded-[16px] bg-[var(--color-primary-soft)] text-[#245C36] dark:text-[#A4D9B5] flex items-center justify-center mb-3.5">
          {icon}
        </div>
      ) : null}
      <h3 className="font-article-title text-lg font-bold text-[var(--color-ink)] leading-snug">
        {title}
      </h3>
      <p className="text-sm text-[var(--color-muted)] mt-1.5 max-w-md leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
