'use client';

import { memo } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, AlertTriangle, TrendingUp, Info } from 'lucide-react';
import type { AiInsightItem, AiInsightImpact } from '@/lib/intelligence-types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

const IMPACT_STYLES: Record<
  AiInsightImpact,
  { label: string; border: string; bg: string; icon: typeof Sparkles }
> = {
  high: {
    label: 'High impact',
    border: 'border-emerald-500/30',
    bg: 'bg-emerald-500/5',
    icon: TrendingUp,
  },
  medium: {
    label: 'Medium impact',
    border: 'border-blue-500/30',
    bg: 'bg-blue-500/5',
    icon: Sparkles,
  },
  warning: {
    label: 'Warning',
    border: 'border-amber-500/40',
    bg: 'bg-amber-500/5',
    icon: AlertTriangle,
  },
  info: {
    label: 'Insight',
    border: 'border-border/60',
    bg: 'bg-muted/30',
    icon: Info,
  },
};

const BriefingCard = memo(function BriefingCard({ item }: { item: AiInsightItem }) {
  const style = IMPACT_STYLES[item.impact] ?? IMPACT_STYLES.info;
  const Icon = style.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn('rounded-xl border p-4 sm:p-5', style.border, style.bg)}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-background/80 p-2 shadow-sm">
          <Icon className="h-4 w-4 text-foreground/80" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
              {style.label}
            </Badge>
          </div>
          <h3 className="font-semibold text-sm sm:text-base leading-snug">{item.title}</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">{item.body}</p>
          {item.action ? (
            <p className="text-sm font-medium text-foreground/90 pt-1 border-t border-border/40">
              → {item.action}
            </p>
          ) : null}
        </div>
      </div>
    </motion.div>
  );
});

export const AiDailyBriefing = memo(function AiDailyBriefing({
  items,
  provider,
  isLoading,
}: {
  items: AiInsightItem[];
  provider?: string;
  isLoading?: boolean;
}) {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (!items.length) return null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#1877F2]" />
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight">AI Daily Briefing</h2>
        </div>
        {provider ? (
          <span className="text-xs text-muted-foreground">Powered by {provider}</span>
        ) : null}
      </div>
      <div className="grid gap-3 sm:gap-4">
        {items.map((item) => (
          <BriefingCard key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
});