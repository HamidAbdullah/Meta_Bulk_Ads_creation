'use client';

import { memo } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export type MetricTileProps = {
  label: string;
  value: string;
  icon?: LucideIcon;
  hint?: string;
  className?: string;
};

export const MetricTile = memo(function MetricTile({
  label,
  value,
  icon: Icon,
  hint,
  className,
}: MetricTileProps) {
  return (
    <Card className={cn('border-border/60 shadow-sm', className)}>
      <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
          {label}
        </CardTitle>
        {Icon ? <Icon className="h-4 w-4 text-muted-foreground/60 shrink-0" /> : null}
      </CardHeader>
      <CardContent>
        <p className="text-xl sm:text-2xl font-bold tabular-nums">{value}</p>
        {hint ? <p className="text-[11px] text-muted-foreground mt-1">{hint}</p> : null}
      </CardContent>
    </Card>
  );
});

export const MetricGridSkeleton = memo(function MetricGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i}>
          <CardHeader className="pb-2">
            <Skeleton className="h-3 w-16" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-7 w-20" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
});
