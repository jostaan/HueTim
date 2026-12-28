import type { ReactNode } from 'react';

export interface CardProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: CardProps) {
  return (
    <section className={`card-surface p-4 md:p-6 ${className}`}>
      {title || action ? (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            {title ? (
              <h2 className="text-lg font-semibold text-[#1F1535] leading-snug">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="text-sm text-[#5A5A5A] mt-1">{subtitle}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
