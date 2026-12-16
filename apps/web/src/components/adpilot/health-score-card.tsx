'use client';

import { cn } from '@/lib/utils';
import type { AccountHealthScore, HealthState } from '@bulk-ads/shared';
import { HealthBadge } from './health-badge';
import Link from 'next/link';

const RING: Record<HealthState, string> = {
  healthy: 'stroke-emerald-500',
  needs_attention: 'stroke-amber-500',
  broken: 'stroke-rose-500',
};

export function HealthScoreCard({
  health,
  href = '/recommendations',
}: {
  health: AccountHealthScore;
  href?: string;
}) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.min(100, Math.max(0, health.score)) / 100) * c;

  return (
    <Link
      href={href}
      className="flex items-center gap-4 rounded-xl border border-border/70 bg-card/50 p-4 transition-colors hover:bg-muted/40"
    >
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" className="stroke-muted" strokeWidth="8" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            className={cn(RING[health.state])}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tabular-nums">{health.score}</span>
          <span className="text-[10px] text-muted-foreground uppercase tracking-wide">Health</span>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <HealthBadge state={health.state} />
        <p className="text-sm text-muted-foreground">
          {health.drivers.length > 0
            ? health.drivers.slice(0, 2).join(' · ')
            : 'All clear — tracking, creatives, overlap, pacing, and policy look healthy.'}
        </p>
      </div>
    </Link>
  );
}
