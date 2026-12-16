'use client';

import Link from 'next/link';
import { useCreditsSummary } from '@/hooks/use-credits';
import { CreditIcon, formatCreditRatio } from '@/components/credits/credit-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Small header chip: remaining credits / monthly grant. Credits only — no hours. */
export function CreditsWidget({ className }: { className?: string }) {
  const { data, isLoading, isError } = useCreditsSummary();

  if (isLoading) {
    return <Skeleton className={cn('h-8 w-32 rounded-full', className)} />;
  }

  if (isError || !data) {
    return null;
  }

  return (
    <Link
      href="/settings?tab=billing"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-2.5 py-1.5 shadow-sm hover:bg-accent/40 transition-colors',
        className,
      )}
      title="Credits remaining / monthly grant"
    >
      <CreditIcon className="h-3.5 w-3.5 text-[#1877F2]" />
      <span className="text-sm font-semibold tabular-nums leading-none">
        {formatCreditRatio(data.available, data.monthlyGrant)}
      </span>
    </Link>
  );
}
