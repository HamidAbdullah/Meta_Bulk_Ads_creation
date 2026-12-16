import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import type { HealthState } from '@bulk-ads/shared';
import { creativeHealthLabel, healthLabel } from '@bulk-ads/shared';

const STATE_CLASS: Record<HealthState, string> = {
  healthy: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  needs_attention: 'bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/25',
  broken: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/20',
};

export function HealthBadge({
  state,
  variant = 'account',
  className,
}: {
  state: HealthState;
  /** account uses Healthy/Needs attention/Broken; creative uses Healthy/Fatiguing/Fatigued */
  variant?: 'account' | 'creative';
  className?: string;
}) {
  const label = variant === 'creative' ? creativeHealthLabel(state) : healthLabel(state);
  return (
    <Badge variant="outline" className={cn('border font-medium', STATE_CLASS[state], className)}>
      {label}
    </Badge>
  );
}
