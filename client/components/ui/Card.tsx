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
              <h2 className="font-article-title text-[19px] font-bold text-[var(--color-ink)] leading-snug">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="text-sm text-[var(--color-muted)] mt-1 leading-relaxed">
                {subtitle}
              </p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
