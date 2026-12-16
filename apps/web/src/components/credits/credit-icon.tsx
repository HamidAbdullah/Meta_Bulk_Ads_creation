'use client';

import { cn } from '@/lib/utils';

/** Unique credit mark — used everywhere credits appear. */
export function CreditIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden
    >
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="1.5" opacity="0.55" />
      <path
        d="M12 7.75v8.5M9.75 9.5c.55-.7 1.35-1.05 2.25-1.05 1.45 0 2.5.85 2.5 2.05 0 1.05-.7 1.7-2.15 2.05l-1.1.25c-1.2.3-1.75.75-1.75 1.55 0 .9.85 1.55 2.2 1.55.95 0 1.7-.35 2.2-.95"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Format used/remaining as `used / total` (e.g. 1,630 / 100,000). */
export function formatCreditRatio(usedOrRemaining: number, total: number) {
  return `${(usedOrRemaining ?? 0).toLocaleString()} / ${(total ?? 0).toLocaleString()}`;
}
