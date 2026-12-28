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
    <div className="flex flex-col items-center justify-center text-center py-8 px-4">
      {icon ? (
        <div className="w-12 h-12 rounded-full bg-[#F4EEF9] text-[#622599] flex items-center justify-center mb-3">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-semibold text-[#1F1535]">{title}</h3>
      <p className="text-sm text-[#5A5A5A] mt-1 max-w-md">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
