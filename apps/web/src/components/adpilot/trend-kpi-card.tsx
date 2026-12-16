import { cn } from '@/lib/utils';
import type { HomeKpiCard } from '@bulk-ads/shared';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function TrendKpiCard({ kpi }: { kpi: HomeKpiCard }) {
  const trend = kpi.trendPct;
  const TrendIcon =
    trend == null ? Minus : trend > 0 ? TrendingUp : trend < 0 ? TrendingDown : Minus;
  const trendColor =
    trend == null
      ? 'text-muted-foreground'
      : trend > 0
        ? 'text-emerald-600 dark:text-emerald-400'
        : trend < 0
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-muted-foreground';

  const targetColor =
    kpi.vsTarget === 'above'
      ? 'text-emerald-700 dark:text-emerald-400'
      : kpi.vsTarget === 'below'
        ? 'text-rose-700 dark:text-rose-400'
        : 'text-foreground';

  return (
    <div className="rounded-xl border border-border/70 bg-card/50 p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {kpi.label}
        </p>
        {kpi.maturing ? (
          <Badge variant="outline" className="text-[10px] font-normal text-amber-700 border-amber-500/30">
            Still maturing
          </Badge>
        ) : null}
      </div>
      <p className={cn('text-2xl font-semibold tabular-nums tracking-tight', targetColor)}>
        {kpi.formatted}
      </p>
      <div className={cn('flex items-center gap-1 text-xs', trendColor)}>
        <TrendIcon className="h-3.5 w-3.5" />
        {trend == null ? (
          <span>vs prior period — n/a</span>
        ) : (
          <span>
            {trend > 0 ? '+' : ''}
            {trend.toFixed(1)}% vs prior
          </span>
        )}
      </div>
    </div>
  );
}
