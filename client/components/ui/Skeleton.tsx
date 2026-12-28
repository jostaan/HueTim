export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-[10px] bg-[var(--color-skeleton)] animate-pulse ${className}`}
    />
  );
}
