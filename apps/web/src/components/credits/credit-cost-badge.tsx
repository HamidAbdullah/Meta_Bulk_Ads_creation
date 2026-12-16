'use client';

import { CREDIT_COST_TOOLTIPS, CREDIT_COSTS } from '@bulk-ads/shared';
import { Badge } from '@/components/ui/badge';
import { CreditIcon } from '@/components/credits/credit-icon';
import { cn } from '@/lib/utils';

const LABELS: Record<string, string> = {
  imageAd: 'Image publish',
  videoAd: 'Video publish',
  carouselAd: 'Carousel publish',
  multiSizeAiBundle: 'Multi-size AI',
  aiRecommendationBatch: 'AI recommendations',
  aiCreativeAnalysis: 'Creative analysis',
  aiAudienceInsight: 'Audience insight',
  aiPerformanceInsights: 'Performance insights',
  instantAudit: 'Instant audit',
};

export function CreditCostBadge({
  costKey,
  amount,
  className,
}: {
  costKey?: keyof typeof CREDIT_COSTS;
  amount?: number;
  className?: string;
}) {
  const value = amount ?? (costKey ? CREDIT_COSTS[costKey] : 0);
  const tip = costKey ? CREDIT_COST_TOOLTIPS[costKey] : undefined;
  const label = costKey ? LABELS[costKey] ?? costKey : 'Credits';

  return (
    <Badge
      variant="outline"
      title={tip ? `${label}: ${tip}` : `${value} credits`}
      className={cn('tabular-nums font-medium gap-1', className)}
    >
      <CreditIcon className="h-3 w-3 text-[#1877F2]" />
      {value.toLocaleString()}
    </Badge>
  );
}
