'use client';

import { Badge } from '@/components/ui/badge';
import type { DisplayStatus } from '@bulk-ads/shared';
import { cn } from '@/lib/utils';

const CONFIG: Record<DisplayStatus, { label: string; variant: 'success' | 'secondary' | 'warning' }> = {
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'warning' },
  draft: { label: 'Draft', variant: 'secondary' },
};

export function DisplayStatusBadge({
  status,
  className,
}: {
  status: DisplayStatus;
  className?: string;
}) {
  const c = CONFIG[status];
  return (
    <Badge variant={c.variant} className={cn('capitalize', className)}>
      {c.label}
    </Badge>
  );
}
