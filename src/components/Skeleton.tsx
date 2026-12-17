export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`kairos-shimmer rounded-lg border border-line/40 bg-surface/70 ${className}`}
    />
  );
}
