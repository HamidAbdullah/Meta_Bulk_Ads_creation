'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { EvidenceRowData } from '@bulk-ads/shared';
import { HealthBadge } from './health-badge';

/**
 * PDD §5 evidence row: what is happening · evidence in one line · single action.
 */
export function EvidenceRow({
  row,
  onAction,
  className,
}: {
  row: EvidenceRowData;
  onAction?: () => void;
  className?: string;
}) {
  const action = row.actionHref ? (
    <Button asChild size="sm" variant="secondary" className="shrink-0 gap-1.5">
      <Link href={row.actionHref}>
        {row.actionLabel}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </Button>
  ) : (
    <Button size="sm" variant="secondary" className="shrink-0" onClick={onAction}>
      {row.actionLabel}
    </Button>
  );

  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-border/70 bg-card/40 px-4 py-3',
        row.source === 'watchdog' && 'border-amber-500/40 bg-amber-500/5',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <HealthBadge state={row.severity} />
          <p className="text-sm font-medium leading-snug">{row.title}</p>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">{row.evidence}</p>
      </div>
      {action}
    </div>
  );
}
