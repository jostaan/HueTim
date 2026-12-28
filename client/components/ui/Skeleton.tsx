export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-[8px] bg-[#E8DEF2] animate-pulse ${className}`}
    />
  );
}
